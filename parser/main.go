// Command parser reads CS2 demos and reports kills, rounds and clutches.
//
// Service mode (default): consumes jobs from RabbitMQ queue "parse.jobs"
// and publishes results to "parse.results".
//
// Local test mode: parser -file path/to/demo.dem   (prints JSON to stdout)
//
// Voice mode (render worker): parser -voice path/to/demo.dem -out folder   (voice.json + .ogg clips)
package main

import (
	"bufio"
	"compress/gzip"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/klauspost/compress/zstd"
	amqp "github.com/rabbitmq/amqp091-go"
)

const (
	jobsQueue    = "parse.jobs"
	resultsQueue = "parse.results"
)

type Job struct {
	MatchID int64  `json:"matchId"`
	DemoURL string `json:"demoUrl"`
}

type ResultMessage struct {
	MatchID int64   `json:"matchId"`
	OK      bool    `json:"ok"`
	Error   string  `json:"error,omitempty"`
	Result  *Result `json:"result,omitempty"`
	// Replay: data for the website's 2D replay. The backend saves it to storage as it is.
	Replay *Replay `json:"replay,omitempty"`
}

func main() {
	file := flag.String("file", "", "parse a local demo file and print JSON")
	replayOut := flag.String("replay", "", "with -file: also write the 2D replay JSON to this file")
	voiceDemo := flag.String("voice", "", "extract the players' voice chat from this demo (render worker)")
	voiceOut := flag.String("out", "voice", "with -voice: folder for voice.json and the .ogg clips")
	flag.Parse()

	if *voiceDemo != "" {
		if err := extractVoice(*voiceDemo, *voiceOut); err != nil {
			log.Fatal(err)
		}
		return
	}

	if *file != "" {
		if err := parseLocal(*file, *replayOut); err != nil {
			log.Fatal(err)
		}
		return
	}

	url := getenv("AMQP_URL", "amqp://guest:guest@localhost:5672/")
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	for {
		err := run(ctx, url)
		if ctx.Err() != nil {
			return
		}
		log.Printf("connection lost: %v; retrying in 5s", err)
		select {
		case <-ctx.Done():
			return
		case <-time.After(5 * time.Second):
		}
	}
}

func run(ctx context.Context, url string) error {
	conn, err := amqp.Dial(url)
	if err != nil {
		return err
	}
	defer conn.Close()

	ch, err := conn.Channel()
	if err != nil {
		return err
	}
	defer ch.Close()

	for _, q := range []string{jobsQueue, resultsQueue} {
		if _, err := ch.QueueDeclare(q, true, false, false, false, nil); err != nil {
			return err
		}
	}
	// One demo at a time per parser; run more containers to go faster.
	if err := ch.Qos(1, 0, false); err != nil {
		return err
	}
	deliveries, err := ch.Consume(jobsQueue, "", false, false, false, false, nil)
	if err != nil {
		return err
	}
	log.Printf("waiting for jobs on %s", jobsQueue)

	for {
		select {
		case <-ctx.Done():
			return nil
		case d, ok := <-deliveries:
			if !ok {
				return fmt.Errorf("delivery channel closed")
			}
			msg := handle(ctx, d.Body)
			body, _ := json.Marshal(msg)
			pubErr := ch.PublishWithContext(ctx, "", resultsQueue, false, false, amqp.Publishing{
				ContentType:  "application/json",
				DeliveryMode: amqp.Persistent,
				Body:         body,
			})
			if pubErr != nil {
				_ = d.Nack(false, true)
				return pubErr
			}
			_ = d.Ack(false)
		}
	}
}

func handle(ctx context.Context, body []byte) ResultMessage {
	var job Job
	if err := json.Unmarshal(body, &job); err != nil {
		return ResultMessage{OK: false, Error: "bad job: " + err.Error()}
	}
	start := time.Now()
	res, err := downloadAndParse(ctx, job.DemoURL)
	if err != nil {
		log.Printf("match %d: %v", job.MatchID, err)
		return ResultMessage{MatchID: job.MatchID, OK: false, Error: err.Error()}
	}
	log.Printf("match %d: %d rounds, %d kills in %s", job.MatchID, len(res.Rounds), len(res.Kills),
		time.Since(start).Round(time.Millisecond))
	return ResultMessage{MatchID: job.MatchID, OK: true, Result: res, Replay: res.Replay}
}

func downloadAndParse(ctx context.Context, url string) (*Result, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Minute)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("download: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode/100 != 2 {
		return nil, fmt.Errorf("download: HTTP %d", resp.StatusCode)
	}

	// Save to a temp file first so a slow parse doesn't hold the HTTP connection open.
	tmp, err := os.CreateTemp("", "demo-*")
	if err != nil {
		return nil, err
	}
	defer os.Remove(tmp.Name())
	defer tmp.Close()
	if _, err := io.Copy(tmp, resp.Body); err != nil {
		return nil, fmt.Errorf("download: %w", err)
	}
	if _, err := tmp.Seek(0, io.SeekStart); err != nil {
		return nil, err
	}
	return parseStream(tmp)
}

// parseStream handles plain .dem, .dem.gz and .dem.zst by looking at the first bytes.
func parseStream(r io.Reader) (*Result, error) {
	br := bufio.NewReaderSize(r, 1<<20)
	magic, _ := br.Peek(4)

	switch {
	case len(magic) >= 2 && magic[0] == 0x1f && magic[1] == 0x8b:
		gz, err := gzip.NewReader(br)
		if err != nil {
			return nil, err
		}
		defer gz.Close()
		return Parse(gz)
	case len(magic) == 4 && magic[0] == 0x28 && magic[1] == 0xb5 && magic[2] == 0x2f && magic[3] == 0xfd:
		zr, err := zstd.NewReader(br)
		if err != nil {
			return nil, err
		}
		defer zr.Close()
		return Parse(zr)
	default:
		return Parse(br)
	}
}

func parseLocal(path, replayOut string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	res, err := parseStream(f)
	if err != nil {
		return err
	}
	if replayOut != "" {
		data, err := json.Marshal(res.Replay)
		if err != nil {
			return err
		}
		if err := os.WriteFile(replayOut, data, 0o644); err != nil {
			return err
		}
		log.Printf("replay: %d rounds, %d KB written to %s", len(res.Replay.Rounds), len(data)/1024, replayOut)
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	return enc.Encode(res)
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
