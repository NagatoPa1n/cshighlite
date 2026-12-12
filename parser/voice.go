package main

// Voice extraction: the players' own voice chat, straight from the demo's voice packets, without the
// game sound around it. The render worker runs `parser -voice match.dem -out dir` for voice chat
// subtitles: Whisper then hears one clean voice at a time and knows who it is.
//
// Output: dir/voice.json (the index below) and one Ogg Opus file per clip. The Opus packets are copied
// as they are (no decoding here, so no codec library is needed); FFmpeg plays them.

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"hash/crc32"
	"log"
	"os"
	"path/filepath"

	dem "github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs"
	"github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs/common"
	"github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs/msg"
)

// VoiceIndex is dir/voice.json.
type VoiceIndex struct {
	Version  int         `json:"version"`
	TickRate float64     `json:"tickRate"`
	Clips    []VoiceClip `json:"clips"`
	// Packets that could not be read (checksum, unknown layout): a few are normal, many mean a new format.
	Skipped int `json:"skipped"`
}

// VoiceClip is one stretch of one player talking, as an .ogg file that starts at StartTick.
type VoiceClip struct {
	SteamID   string  `json:"steamId"`
	Name      string  `json:"name"`
	Team      string  `json:"team"` // "T", "CT" or "" (spectator / unknown)
	StartTick int     `json:"startTick"`
	EndTick   int     `json:"endTick"`
	Seconds   float64 `json:"seconds"`
	File      string  `json:"file"`
}

const (
	voiceIndexVersion = 1
	// A new clip starts when a player's next packet comes this much later than the sound so far ends:
	// keeps every clip in step with the demo's ticks.
	voiceResyncSeconds = 0.3
)

// openClip is a clip being written.
type openClip struct {
	clip    VoiceClip
	ogg     *oggOpusWriter
	samples int // 48 kHz samples written
}

func extractVoice(demoPath, outDir string) error {
	f, err := os.Open(demoPath)
	if err != nil {
		return err
	}
	defer f.Close()
	if err := os.MkdirAll(outDir, 0o755); err != nil {
		return err
	}

	p := dem.NewParser(f)
	defer p.Close()
	idx := VoiceIndex{Version: voiceIndexVersion, Clips: []VoiceClip{}}
	open := map[uint64]*openClip{}
	var writeErr error

	rate := func() float64 {
		if r := p.TickRate(); r > 0 {
			return r
		}
		return 64
	}
	closeClip := func(xuid uint64) {
		c := open[xuid]
		if c == nil {
			return
		}
		delete(open, xuid)
		if err := c.ogg.Close(); err != nil && writeErr == nil {
			writeErr = err
		}
		c.clip.Seconds = float64(c.samples) / 48000
		c.clip.EndTick = c.clip.StartTick + int(c.clip.Seconds*rate()+0.5)
		idx.Clips = append(idx.Clips, c.clip)
	}

	p.RegisterNetMessageHandler(func(m *msg.CSVCMsg_VoiceData) {
		xuid := m.GetXuid()
		if xuid == 0 || m.GetAudio() == nil {
			return
		}
		packets, ok := opusPackets(m.GetAudio())
		if !ok {
			idx.Skipped++
			return
		}
		if len(packets) == 0 {
			return
		}
		dur := 0
		for _, pk := range packets {
			dur += opusSamples48(pk)
		}
		// The packet arrives when its sound ends: it started dur earlier.
		tick := p.GameState().IngameTick()
		start := tick - int(float64(dur)/48000*rate()+0.5)

		c := open[xuid]
		if c != nil {
			soundEnd := float64(c.clip.StartTick) + float64(c.samples)/48000*rate()
			if float64(start) > soundEnd+voiceResyncSeconds*rate() {
				closeClip(xuid)
				c = nil
			}
		}
		if c == nil {
			name, team := voicePlayer(p, xuid)
			file := fmt.Sprintf("v%05d.ogg", len(idx.Clips)+len(open)+1)
			w, err := newOggOpusWriter(filepath.Join(outDir, file), uint32(xuid))
			if err != nil {
				if writeErr == nil {
					writeErr = err
				}
				return
			}
			c = &openClip{clip: VoiceClip{SteamID: fmt.Sprint(xuid), Name: name, Team: team, StartTick: start, File: file}, ogg: w}
			open[xuid] = c
		}
		for _, pk := range packets {
			n := opusSamples48(pk)
			c.samples += n
			if err := c.ogg.WritePacket(pk, uint64(c.samples)); err != nil && writeErr == nil {
				writeErr = err
			}
		}
	})

	if err := p.ParseToEnd(); err != nil && len(idx.Clips) == 0 && len(open) == 0 {
		return fmt.Errorf("parse demo: %w", err)
	}
	for xuid := range open {
		closeClip(xuid)
	}
	if writeErr != nil {
		return writeErr
	}
	idx.TickRate = rate()
	data, err := json.Marshal(idx)
	if err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(outDir, "voice.json"), data, 0o644); err != nil {
		return err
	}
	log.Printf("voice: %d clips, %d unreadable packets, written to %s", len(idx.Clips), idx.Skipped, outDir)
	return nil
}

func voicePlayer(p dem.Parser, xuid uint64) (name, team string) {
	for _, pl := range p.GameState().Participants().All() {
		if pl == nil || pl.SteamID64 != xuid {
			continue
		}
		switch pl.Team {
		case common.TeamTerrorists:
			team = "T"
		case common.TeamCounterTerrorists:
			team = "CT"
		}
		return pl.Name, team
	}
	return "", ""
}

// opusPackets returns the Opus packets in one voice message. ok = false for a message that can't be read.
func opusPackets(a *msg.CMsgVoiceAudio) (packets [][]byte, ok bool) {
	data := a.GetVoiceData()
	if len(data) == 0 {
		return nil, true
	}
	switch a.GetFormat() {
	case msg.VoiceDataFormatT_VOICEDATA_FORMAT_OPUS:
		// Plain Opus (what CS2 demos use: 48 kHz, one 10 ms packet per message). packet_offsets holds
		// where each of the num_packets packets ends, padded with zeros: [61 0 0 0].
		offs := a.GetPacketOffsets()
		if n := int(a.GetNumPackets()); n < len(offs) {
			offs = offs[:max(n, 0)]
		}
		if len(offs) <= 1 {
			return [][]byte{data}, true
		}
		prev := 0
		for _, o := range offs {
			end := int(o)
			if end <= prev || end > len(data) {
				return nil, false
			}
			packets = append(packets, data[prev:end])
			prev = end
		}
		if prev < len(data) {
			packets = append(packets, data[prev:])
		}
		return packets, true
	case msg.VoiceDataFormatT_VOICEDATA_FORMAT_STEAM:
		return steamVoicePackets(data)
	default:
		return nil, false
	}
}

// steamVoicePackets reads Steam's voice format:
//
//	u64 steamid | u8 0x0B | u16 sample rate | u8 type (6 = Opus frames, 0 = silence) | u16 length |
//	payload | u32 CRC32 of everything before it
//
// and the payload is a list of [i16 length][u16 frame number][Opus packet], ended by length -1.
func steamVoicePackets(b []byte) ([][]byte, bool) {
	if len(b) < 18 || b[8] != 0x0B {
		return nil, false
	}
	if crc32.ChecksumIEEE(b[:len(b)-4]) != binary.LittleEndian.Uint32(b[len(b)-4:]) {
		return nil, false
	}
	kind := b[11]
	length := int(binary.LittleEndian.Uint16(b[12:14]))
	if kind == 0x0 {
		return nil, true // silence
	}
	if kind != 0x6 || 14+length > len(b)-4 {
		return nil, false
	}
	payload := b[14 : 14+length]
	var out [][]byte
	for len(payload) >= 2 {
		n := int(int16(binary.LittleEndian.Uint16(payload)))
		if n == -1 {
			break
		}
		if n < 0 || len(payload) < 4+n {
			return nil, false
		}
		if n > 0 {
			out = append(out, payload[4:4+n])
		}
		payload = payload[4+n:]
	}
	return out, true
}

// opusSamples48 is how long an Opus packet plays, in 48 kHz samples (from its TOC byte, RFC 6716 3.1).
func opusSamples48(pk []byte) int {
	if len(pk) == 0 {
		return 0
	}
	cfg := int(pk[0] >> 3)
	var tenths int // frame length in 1/10 ms
	switch {
	case cfg < 12: // SILK: 10, 20, 40, 60 ms
		tenths = []int{100, 200, 400, 600}[cfg%4]
	case cfg < 16: // hybrid: 10, 20 ms
		tenths = []int{100, 200}[cfg%2]
	default: // CELT: 2.5, 5, 10, 20 ms
		tenths = []int{25, 50, 100, 200}[cfg%4]
	}
	frames := 1
	switch pk[0] & 3 {
	case 1, 2:
		frames = 2
	case 3:
		if len(pk) < 2 {
			return 0
		}
		frames = int(pk[1] & 0x3F)
	}
	return frames * tenths * 48 / 10
}

/* ---------- Ogg Opus files (RFC 7845) ---------- */

type oggOpusWriter struct {
	f              *os.File
	serial         uint32
	seq            uint32
	pending        []byte
	pendingGranule uint64
}

func newOggOpusWriter(path string, serial uint32) (*oggOpusWriter, error) {
	f, err := os.Create(path)
	if err != nil {
		return nil, err
	}
	w := &oggOpusWriter{f: f, serial: serial}
	head := new(bytes.Buffer)
	head.WriteString("OpusHead")
	head.WriteByte(1)                                      // version
	head.WriteByte(1)                                      // mono
	binary.Write(head, binary.LittleEndian, uint16(0))     // pre-skip
	binary.Write(head, binary.LittleEndian, uint32(48000)) // original sample rate (informational)
	binary.Write(head, binary.LittleEndian, int16(0))      // gain
	head.WriteByte(0)                                      // channel mapping family
	tags := new(bytes.Buffer)
	tags.WriteString("OpusTags")
	binary.Write(tags, binary.LittleEndian, uint32(len("cshighlite")))
	tags.WriteString("cshighlite")
	binary.Write(tags, binary.LittleEndian, uint32(0))
	if err := w.page(head.Bytes(), 0, 0x02); err != nil { // beginning of stream
		f.Close()
		return nil, err
	}
	if err := w.page(tags.Bytes(), 0, 0); err != nil {
		f.Close()
		return nil, err
	}
	return w, nil
}

// WritePacket writes one Opus packet; granule = 48 kHz samples played once it is done.
// Each packet is held back until the next one comes, so the last can carry the end-of-stream flag.
func (w *oggOpusWriter) WritePacket(pk []byte, granule uint64) error {
	var err error
	if w.pending != nil {
		err = w.page(w.pending, w.pendingGranule, 0)
	}
	w.pending = append([]byte(nil), pk...)
	w.pendingGranule = granule
	return err
}

// Close writes the last packet with the end-of-stream flag.
func (w *oggOpusWriter) Close() error {
	var err error
	if w.pending != nil {
		err = w.page(w.pending, w.pendingGranule, 0x04)
		w.pending = nil
	}
	if cerr := w.f.Close(); err == nil {
		err = cerr
	}
	return err
}

func (w *oggOpusWriter) page(packet []byte, granule uint64, flags byte) error {
	var segs []byte
	n := len(packet)
	for n >= 255 {
		segs = append(segs, 255)
		n -= 255
	}
	segs = append(segs, byte(n))
	h := make([]byte, 27, 27+len(segs)+len(packet))
	copy(h, "OggS")
	h[4] = 0
	h[5] = flags
	binary.LittleEndian.PutUint64(h[6:], granule)
	binary.LittleEndian.PutUint32(h[14:], w.serial)
	binary.LittleEndian.PutUint32(h[18:], w.seq)
	h[26] = byte(len(segs))
	h = append(h, segs...)
	h = append(h, packet...)
	binary.LittleEndian.PutUint32(h[22:], oggCRC(h))
	w.seq++
	_, err := w.f.Write(h)
	return err
}

var oggTable = func() (t [256]uint32) {
	for i := range t {
		r := uint32(i) << 24
		for j := 0; j < 8; j++ {
			if r&0x80000000 != 0 {
				r = r<<1 ^ 0x04C11DB7
			} else {
				r <<= 1
			}
		}
		t[i] = r
	}
	return
}()

// oggCRC is Ogg's CRC32 (polynomial 0x04C11DB7, not reflected), over the page with its CRC field zero.
func oggCRC(b []byte) uint32 {
	var crc uint32
	for _, c := range b {
		crc = crc<<8 ^ oggTable[byte(crc>>24)^c]
	}
	return crc
}
