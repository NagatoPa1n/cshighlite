package main

import (
	"errors"
	"io"
	"math"
	"slices"
	"strconv"

	dem "github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs"
	"github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs/common"
	"github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs/events"
	"github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs/msg"
)

// Result is sent to the backend as JSON. Field names match ParseMessages.java.
type Result struct {
	MapName  string   `json:"mapName"`
	TickRate int      `json:"tickRate"`
	Players  []Player `json:"players"`
	Rounds   []Round  `json:"rounds"`
	Kills    []Kill   `json:"kills"`
	Clutches []Clutch `json:"clutches"`
	// Replay goes to the backend next to the result (ResultMessage.Replay), not inside it.
	Replay *Replay `json:"-"`
}

type Player struct {
	SteamID string `json:"steamId"`
	Name    string `json:"name"`
	Team    string `json:"team"`
}

type Round struct {
	Number    int           `json:"number"`
	StartTick int           `json:"startTick"`
	EndTick   int           `json:"endTick"`
	Winner    string        `json:"winner"`
	Players   []RoundPlayer `json:"players"`
}

// RoundPlayer: who played on which side in a round. Slot is the player's slot in the demo,
// which CS2 uses to pick whose voice chat to play back (tv_listen_voice_indices).
type RoundPlayer struct {
	SteamID string `json:"steamId"`
	Slot    int    `json:"slot"`
	Team    string `json:"team"`
}

type Kill struct {
	Round         int     `json:"round"`
	Tick          int     `json:"tick"`
	Attacker      string  `json:"attacker"`
	Victim        string  `json:"victim"`
	Weapon        string  `json:"weapon"`
	Headshot      bool    `json:"headshot"`
	Wallbang      bool    `json:"wallbang"`
	ThroughSmoke  bool    `json:"throughSmoke"`
	NoScope       bool    `json:"noScope"`
	AttackerBlind bool    `json:"attackerBlind"`
	TeamKill      bool    `json:"teamKill"`
	Distance      float64 `json:"distance"`
}

// Clutch: a player who became the last one alive on their team.
type Clutch struct {
	Round     int    `json:"round"`
	SteamID   string `json:"steamId"`
	Vs        int    `json:"vs"`
	Won       bool   `json:"won"`
	StartTick int    `json:"startTick"`
	EndTick   int    `json:"endTick"`
}

// dropRoundsFrom removes rounds numbered n or higher, with their kills and clutches.
func (res *Result) dropRoundsFrom(n int) {
	res.Rounds = slices.DeleteFunc(res.Rounds, func(r Round) bool { return r.Number >= n })
	res.Kills = slices.DeleteFunc(res.Kills, func(k Kill) bool { return k.Round >= n })
	res.Clutches = slices.DeleteFunc(res.Clutches, func(c Clutch) bool { return c.Round >= n })
}

// Parse reads a CS2 demo and collects rounds, kills and clutch situations.
// Warmup is skipped.
func Parse(r io.Reader) (*Result, error) {
	p := dem.NewParser(r)
	defer p.Close()

	res := &Result{}
	players := map[uint64]Player{}
	rec := newReplayRecorder(p)

	var cur *Round
	alive := map[common.Team]map[uint64]bool{}
	clutches := map[common.Team]*Clutch{}

	remember := func(pl *common.Player) {
		if pl == nil || pl.SteamID64 == 0 {
			return
		}
		players[pl.SteamID64] = Player{SteamID: id(pl), Name: pl.Name, Team: teamName(pl.Team)}
	}

	// v5 no longer exposes the demo header; the map name arrives in the server info message.
	p.RegisterNetMessageHandler(func(m *msg.CSVCMsg_ServerInfo) {
		if name := m.GetMapName(); name != "" {
			res.MapName = name
		}
	})

	// A round starts for us when freeze time ends: everyone alive is in the round.
	p.RegisterEventHandler(func(e events.RoundFreezetimeEnd) {
		gs := p.GameState()
		if gs.IsWarmupPeriod() || !gs.IsMatchStarted() {
			cur = nil
			rec.dropRound()
			return
		}
		cur = &Round{Number: gs.TotalRoundsPlayed() + 1, StartTick: gs.IngameTick()}
		// After a restart (knife round, "live on 3", mp_restartgame) the round count starts again,
		// so rounds already recorded with this number or higher didn't count: forget them.
		res.dropRoundsFrom(cur.Number)
		rec.dropRoundsFrom(cur.Number)
		alive =map[common.Team]map[uint64]bool{
			common.TeamTerrorists:        {},
			common.TeamCounterTerrorists: {},
		}
		clutches = map[common.Team]*Clutch{}
		var inRound []*common.Player
		for _, pl := range gs.Participants().Playing() {
			if pl == nil || pl.SteamID64 == 0 {
				continue
			}
			if pl.Team != common.TeamTerrorists && pl.Team != common.TeamCounterTerrorists {
				continue
			}
			remember(pl)
			inRound = append(inRound, pl)
			// The controller entity index is the player slot + 1.
			cur.Players = append(cur.Players, RoundPlayer{SteamID: id(pl), Slot: pl.EntityID - 1, Team: teamName(pl.Team)})
			if pl.IsAlive() {
				alive[pl.Team][pl.SteamID64] = true
			}
		}
		rec.startRound(cur.Number, cur.StartTick, inRound)
	})

	p.RegisterEventHandler(func(e events.Kill) {
		if cur == nil || e.Victim == nil {
			return
		}
		tick := p.GameState().IngameTick()
		k := Kill{
			Round:         cur.Number,
			Tick:          tick,
			Victim:        id(e.Victim),
			Headshot:      e.IsHeadshot,
			Wallbang:      e.PenetratedObjects > 0,
			ThroughSmoke:  e.ThroughSmoke,
			NoScope:       e.NoScope,
			AttackerBlind: e.AttackerBlind,
			Distance:      float64(e.Distance),
		}
		if e.Weapon != nil {
			k.Weapon = e.Weapon.String()
		}
		if e.Killer != nil {
			k.Attacker = id(e.Killer)
			k.TeamKill = e.Killer.Team == e.Victim.Team
			remember(e.Killer)
		}
		remember(e.Victim)
		res.Kills = append(res.Kills, k)

		if set, ok := alive[e.Victim.Team]; ok {
			delete(set, e.Victim.SteamID64)
		}
		checkClutch(alive, clutches, cur.Number, tick)
	})

	p.RegisterEventHandler(func(e events.RoundEnd) {
		if cur == nil {
			return
		}
		cur.EndTick = p.GameState().IngameTick()
		cur.Winner = teamName(e.Winner)
		res.Rounds = append(res.Rounds, *cur)
		rec.endRound(cur.EndTick, cur.Winner)
		for team, c := range clutches {
			c.Won = team == e.Winner
			c.EndTick = cur.EndTick
			res.Clutches = append(res.Clutches, *c)
		}
		cur = nil
	})

	err := p.ParseToEnd()
	if err != nil && !errors.Is(err, dem.ErrUnexpectedEndOfDemo) {
		return nil, err
	}

	res.TickRate = int(math.Round(p.TickRate()))
	if res.TickRate <= 0 {
		res.TickRate = 64
	}
	for _, pl := range players {
		res.Players = append(res.Players, pl)
	}
	rec.out.MapName = res.MapName
	rec.out.TickRate = res.TickRate
	res.Replay = &rec.out
	return res, nil
}

// checkClutch records the moment a team is down to one player.
func checkClutch(alive map[common.Team]map[uint64]bool, clutches map[common.Team]*Clutch, round, tick int) {
	for _, team := range []common.Team{common.TeamTerrorists, common.TeamCounterTerrorists} {
		enemy := common.TeamCounterTerrorists
		if team == common.TeamCounterTerrorists {
			enemy = common.TeamTerrorists
		}
		if clutches[team] != nil || len(alive[team]) != 1 || len(alive[enemy]) < 1 {
			continue
		}
		var last uint64
		for sid := range alive[team] {
			last = sid
		}
		clutches[team] = &Clutch{
			Round:     round,
			SteamID:   strconv.FormatUint(last, 10),
			Vs:        len(alive[enemy]),
			StartTick: tick,
		}
	}
}

func id(pl *common.Player) string {
	return strconv.FormatUint(pl.SteamID64, 10)
}

func teamName(t common.Team) string {
	switch t {
	case common.TeamTerrorists:
		return "T"
	case common.TeamCounterTerrorists:
		return "CT"
	default:
		return ""
	}
}
