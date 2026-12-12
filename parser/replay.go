package main

import (
	"math"
	"slices"

	dem "github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs"
	"github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs/common"
	"github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs/events"
	"github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs/msg"
)

// Replay is the data for the website's 2D replay: where every player was a few times per second,
// plus kills, grenades and the bomb, round by round. It travels next to Result in the parse.results
// message; the backend stores it as a gzipped JSON file and never reads it.
//
// Positions are game units (x, y). The website turns them into map picture pixels with each map's
// overview numbers (pos_x, pos_y, scale).
type Replay struct {
	Version  int            `json:"v"`
	MapName  string         `json:"map"`
	TickRate int            `json:"tickRate"`
	Step     int            `json:"step"` // ticks between two frames
	Players  []ReplayPlayer `json:"players"`
	Weapons  []string       `json:"weapons"` // frame weapon numbers point into this list
	Rounds   []ReplayRound  `json:"rounds"`
}

type ReplayPlayer struct {
	SteamID string `json:"steamId"`
	Name    string `json:"name"`
}

type ReplayRound struct {
	Number    int                 `json:"n"`
	StartTick int                 `json:"start"`
	EndTick   int                 `json:"end"`
	Winner    string              `json:"winner"`
	Players   []ReplayRoundPlayer `json:"players"`
	// Frames: one per Step ticks from StartTick. Each frame has 6 numbers per round player, in
	// Players order: x, y, yaw (degrees), hp (0 = dead), weapon (index into Weapons, -1 none), flags.
	Frames [][]int      `json:"frames"`
	Kills  []ReplayKill `json:"kills"`
	Nades  []ReplayNade `json:"nades"`
	Bomb   *ReplayBomb  `json:"bomb,omitempty"`
	// Voice: when each player's mic was on (for subtitles with names). Ticks.
	Voice []ReplayVoice `json:"voice,omitempty"`
}

// ReplayVoice: one stretch of a player talking. Packets less than voiceGapSeconds apart are joined.
type ReplayVoice struct {
	Player int `json:"p"`
	Start  int `json:"start"`
	End    int `json:"end"`
}

const voiceGapSeconds = 0.35

// Flags in a frame.
const (
	flagFlashed  = 1
	flagDefusing = 2
	flagHasBomb  = 4
)

type ReplayRoundPlayer struct {
	Player int    `json:"p"` // index into Replay.Players
	Team   string `json:"team"`
	Money  int    `json:"money"`
	Slot   int    `json:"slot"` // demo slot; picks whose voice chat a clip cut from the replay plays
}

type ReplayKill struct {
	Tick     int    `json:"tick"`
	Attacker int    `json:"a"` // index into Replay.Players, -1 = world / unknown
	Victim   int    `json:"v"`
	Weapon   string `json:"w"`
	Headshot bool   `json:"hs,omitempty"`
	Wallbang bool   `json:"wb,omitempty"`
}

// ReplayNade: smoke and molotov have a start and end; flash and HE only a tick (End = Start).
type ReplayNade struct {
	Type    string `json:"type"` // smoke, molotov, flash, he
	Start   int    `json:"start"`
	End     int    `json:"end"`
	X       int    `json:"x"`
	Y       int    `json:"y"`
	Thrower int    `json:"by"`
	id      int64
}

type ReplayBomb struct {
	PlantTick   int    `json:"plant"`
	Site        string `json:"site"`
	X           int    `json:"x"`
	Y           int    `json:"y"`
	DefuseTick  int    `json:"defused,omitempty"`
	ExplodeTick int    `json:"exploded,omitempty"`
}

// replayRecorder collects a Replay while the demo is parsed.
type replayRecorder struct {
	p        dem.Parser
	out      Replay
	players  map[uint64]int
	weapons  map[string]int
	cur      *ReplayRound
	last     *ReplayRound     // the round that ended last: the bomb can explode just after the round end event
	order    []*common.Player // round players, same order as cur.Players
	nextTick int
	open     map[int64]*ReplayNade // smokes and fires still burning, by grenade / inferno id
	talking  map[int]int           // player index -> index in cur.Voice of their latest stretch
}

func newReplayRecorder(p dem.Parser) *replayRecorder {
	r := &replayRecorder{p: p, players: map[uint64]int{}, weapons: map[string]int{}, open: map[int64]*ReplayNade{},
		talking: map[int]int{}}
	r.out.Version = 2 // 2: rounds have voice stretches (ReplayBackfill in the backend re-scans older ones)
	r.out.Players = []ReplayPlayer{}
	r.out.Weapons = []string{}
	r.out.Rounds = []ReplayRound{}

	p.RegisterEventHandler(func(events.FrameDone) { r.sample() })

	// Voice chat: each packet says who is talking (xuid = SteamID64). Only the stretches are kept, not the sound.
	p.RegisterNetMessageHandler(func(m *msg.CSVCMsg_VoiceData) {
		if r.cur == nil || m.GetXuid() == 0 {
			return
		}
		idx, ok := r.players[m.GetXuid()]
		if !ok {
			return
		}
		t := r.tick()
		rate := r.p.TickRate()
		if rate <= 0 {
			rate = 64
		}
		if i, ok := r.talking[idx]; ok && float64(t-r.cur.Voice[i].End) <= voiceGapSeconds*rate {
			r.cur.Voice[i].End = t
			return
		}
		r.cur.Voice = append(r.cur.Voice, ReplayVoice{Player: idx, Start: t, End: t})
		r.talking[idx] = len(r.cur.Voice) - 1
	})

	p.RegisterEventHandler(func(e events.Kill) {
		if r.cur == nil || e.Victim == nil {
			return
		}
		k := ReplayKill{Tick: r.tick(), Attacker: -1, Victim: r.playerIndex(e.Victim),
			Headshot: e.IsHeadshot, Wallbang: e.PenetratedObjects > 0}
		if e.Killer != nil {
			k.Attacker = r.playerIndex(e.Killer)
		}
		if e.Weapon != nil {
			k.Weapon = e.Weapon.String()
		}
		r.cur.Kills = append(r.cur.Kills, k)
	})

	p.RegisterEventHandler(func(e events.SmokeStart) { r.startNade("smoke", int64(e.GrenadeEntityID), e.GrenadeEvent) })
	p.RegisterEventHandler(func(e events.SmokeExpired) { r.endNade(int64(e.GrenadeEntityID)) })
	p.RegisterEventHandler(func(e events.FlashExplode) { r.instantNade("flash", e.GrenadeEvent) })
	p.RegisterEventHandler(func(e events.HeExplode) { r.instantNade("he", e.GrenadeEvent) })
	p.RegisterEventHandler(func(e events.InfernoStart) {
		if r.cur == nil || e.Inferno == nil || e.Inferno.Entity == nil {
			return
		}
		pos := e.Inferno.Entity.Position()
		n := &ReplayNade{Type: "molotov", Start: r.tick(), X: round(pos.X), Y: round(pos.Y), Thrower: -1,
			id: -e.Inferno.UniqueID() - 1} // negative so it can't clash with smoke grenade ids
		if t := e.Inferno.Thrower(); t != nil {
			n.Thrower = r.playerIndex(t)
		}
		r.cur.Nades = append(r.cur.Nades, *n)
		r.open[n.id] = &r.cur.Nades[len(r.cur.Nades)-1]
		r.refreshOpen()
	})
	p.RegisterEventHandler(func(e events.InfernoExpired) {
		if e.Inferno != nil {
			r.endNade(-e.Inferno.UniqueID() - 1)
		}
	})

	p.RegisterEventHandler(func(e events.BombPlanted) {
		if r.cur == nil {
			return
		}
		b := &ReplayBomb{PlantTick: r.tick(), Site: siteName(e.Site)}
		if e.Player != nil {
			pos := e.Player.Position()
			b.X, b.Y = round(pos.X), round(pos.Y)
		}
		r.cur.Bomb = b
	})
	p.RegisterEventHandler(func(e events.BombDefused) {
		round := r.cur
		if round == nil {
			round = r.last
		}
		if round != nil && round.Bomb != nil && round.Bomb.ExplodeTick == 0 {
			round.Bomb.DefuseTick = r.tick()
		}
	})
	p.RegisterEventHandler(func(e events.BombExplode) {
		round := r.cur
		if round == nil {
			round = r.last
		}
		if round != nil && round.Bomb != nil && round.Bomb.DefuseTick == 0 {
			round.Bomb.ExplodeTick = r.tick()
		}
	})
	return r
}

func (r *replayRecorder) tick() int { return r.p.GameState().IngameTick() }

func (r *replayRecorder) playerIndex(pl *common.Player) int {
	if pl == nil || pl.SteamID64 == 0 {
		return -1
	}
	if i, ok := r.players[pl.SteamID64]; ok {
		r.out.Players[i].Name = pl.Name // names can change during a match; keep the last one
		return i
	}
	r.players[pl.SteamID64] = len(r.out.Players)
	r.out.Players = append(r.out.Players, ReplayPlayer{SteamID: id(pl), Name: pl.Name})
	return len(r.out.Players) - 1
}

func (r *replayRecorder) weaponIndex(eq *common.Equipment) int {
	if eq == nil {
		return -1
	}
	name := eq.String()
	if i, ok := r.weapons[name]; ok {
		return i
	}
	r.weapons[name] = len(r.out.Weapons)
	r.out.Weapons = append(r.out.Weapons, name)
	return len(r.out.Weapons) - 1
}

// startRound is called when freeze time ends, with the players of the round.
func (r *replayRecorder) startRound(number, tick int, playing []*common.Player) {
	r.last = nil
	r.talking = map[int]int{}
	r.cur = &ReplayRound{Number: number, StartTick: tick, Players: []ReplayRoundPlayer{},
		Frames: [][]int{}, Kills: []ReplayKill{}, Nades: []ReplayNade{}}
	r.order = r.order[:0]
	r.open = map[int64]*ReplayNade{}
	for _, pl := range playing {
		idx := r.playerIndex(pl)
		if idx < 0 {
			continue
		}
		// The controller entity index is the player slot + 1 (same as RoundPlayer.Slot).
		r.cur.Players = append(r.cur.Players, ReplayRoundPlayer{Player: idx, Team: teamName(pl.Team), Money: pl.Money(), Slot: pl.EntityID - 1})
		r.order = append(r.order, pl)
	}
	if r.out.Step == 0 {
		// About 4 frames per second; the website moves the dots smoothly between frames.
		r.out.Step = 16
		if tr := r.p.TickRate(); tr > 0 {
			r.out.Step = max(1, int(math.Round(tr/4)))
		}
	}
	r.nextTick = tick
	r.sample()
}

func (r *replayRecorder) endRound(tick int, winner string) {
	if r.cur == nil {
		return
	}
	r.cur.EndTick = tick
	r.cur.Winner = winner
	for _, n := range r.open {
		n.End = tick
	}
	r.out.Rounds = append(r.out.Rounds, *r.cur)
	r.last = &r.out.Rounds[len(r.out.Rounds)-1]
	r.cur = nil
}

// dropRound forgets a round that didn't count (warmup, restart).
func (r *replayRecorder) dropRound() { r.cur = nil }

// dropRoundsFrom forgets finished rounds numbered n or higher: they were played before a restart.
func (r *replayRecorder) dropRoundsFrom(n int) {
	r.out.Rounds = slices.DeleteFunc(r.out.Rounds, func(rr ReplayRound) bool { return rr.Number >= n })
	r.last = nil
}

func (r *replayRecorder) sample() {
	if r.cur == nil {
		return
	}
	tick := r.tick()
	if tick < r.nextTick {
		return
	}
	// Ticks can jump; fill the frames in between with the current positions so frame i is always
	// StartTick + i*Step.
	for r.nextTick <= tick {
		frame := make([]int, 0, len(r.order)*6)
		for _, pl := range r.order {
			pos := pl.Position()
			hp := 0
			if pl.IsAlive() {
				hp = pl.Health()
			}
			flags := 0
			if pl.FlashDurationTimeRemaining() > 0 {
				flags |= flagFlashed
			}
			if pl.IsDefusing {
				flags |= flagDefusing
			}
			weapon := -1
			for _, w := range pl.Weapons() {
				if w != nil && w.Type == common.EqBomb {
					flags |= flagHasBomb
				}
			}
			if hp > 0 {
				weapon = r.weaponIndex(pl.ActiveWeapon())
			}
			frame = append(frame, round(pos.X), round(pos.Y), int(math.Round(float64(pl.ViewDirectionX()))), hp, weapon, flags)
		}
		r.cur.Frames = append(r.cur.Frames, frame)
		r.nextTick += r.out.Step
	}
}

func (r *replayRecorder) startNade(kind string, key int64, e events.GrenadeEvent) {
	if r.cur == nil {
		return
	}
	t := r.tick()
	n := ReplayNade{Type: kind, Start: t, End: t, X: round(e.Position.X), Y: round(e.Position.Y),
		Thrower: r.playerIndex(e.Thrower), id: key}
	r.cur.Nades = append(r.cur.Nades, n)
	r.open[key] = &r.cur.Nades[len(r.cur.Nades)-1]
	// Pointers into the slice break when it grows: refresh them all.
	r.refreshOpen()
}

func (r *replayRecorder) endNade(key int64) {
	if r.cur == nil {
		return
	}
	if n, ok := r.open[key]; ok {
		n.End = r.tick()
		delete(r.open, key)
	}
}

func (r *replayRecorder) instantNade(kind string, e events.GrenadeEvent) {
	if r.cur == nil {
		return
	}
	t := r.tick()
	r.cur.Nades = append(r.cur.Nades, ReplayNade{Type: kind, Start: t, End: t,
		X: round(e.Position.X), Y: round(e.Position.Y), Thrower: r.playerIndex(e.Thrower)})
	r.refreshOpen()
}

func (r *replayRecorder) refreshOpen() {
	for i := range r.cur.Nades {
		n := &r.cur.Nades[i]
		if _, ok := r.open[n.id]; ok && n.id != 0 {
			r.open[n.id] = n
		}
	}
}

func siteName(s events.Bombsite) string {
	switch s {
	case events.BombsiteA:
		return "A"
	case events.BombsiteB:
		return "B"
	default:
		return ""
	}
}

func round(v float64) int { return int(math.Round(v)) }
