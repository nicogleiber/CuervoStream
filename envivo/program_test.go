package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestMomentsAndRundown(t *testing.T) {
	dataDir = t.TempDir()
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "TING.wav"), []byte("x"), 0o600)
	os.WriteFile(filepath.Join(dir, "Mi grito.mp3"), []byte("x"), 0o600)
	folders = map[string]string{"sounds": dir}
	state = State{Active: "p", Profiles: []map[string]any{{
		"id":     "p",
		"thirds": []any{map[string]any{"id": "a"}, map[string]any{"id": "b", "guest": "s1"}},
		"screen": map[string]any{"texts": []any{map[string]any{"id": "pausa", "title": "Ya volvemos"}}},
		"momentos": []any{
			map[string]any{"id": "m1", "third": "a", "sound": "ting", "els": map[string]any{"clock": "on", "ticker": "off"}},
			map[string]any{"id": "m2", "screen": "pausa"},
		},
		"rundown": []any{map[string]any{"id": "s1", "momento": "m1"}, map[string]any{"id": "s2", "momento": "m2"}},
	}}}
	live.Sounds = soundList()
	if live.Sounds[0].URL != "/folder/sounds/TING.wav" || live.Sounds[len(live.Sounds)-1].Name != "Mi grito" {
		t.Fatal(live.Sounds)
	}
	live.Ticker, live.Social, live.Passed = true, true, map[string]bool{}
	act("next", "", -1)
	if live.OnAir != "a" || live.Ticker || !live.Social || !live.Clock || live.Sfx.ID != "ting" || live.Step != "s1" {
		t.Fatalf("%+v", live)
	}
	act("next", "", -1)
	if !live.Screen.On || live.Screen.Title != "Ya volvemos" || live.OnAir != "" || !live.Passed["s1"] {
		t.Fatalf("%+v", live)
	}
	act("next", "", -1) // no hay más
	act("step", "s1", -1)
	if live.Screen.On || live.Step != "s1" || live.Passed["s1"] {
		t.Fatalf("%+v", live)
	}
	act("third-next", "", -1)
	if live.OnAir != "b" {
		t.Fatal(live.OnAir)
	}
	act("clear", "", -1)
	if live.OnAir != "" || live.Social || !live.Clock || live.Sfx.URL != "" {
		t.Fatalf("%+v", live)
	}
	act("guest", "s1", -1)
	if live.OnAir != "b" {
		t.Fatal("el invitado tenía que traer su zócalo", live.OnAir)
	}
	act("guest", "s1", -1)
	if live.OnAir != "" {
		t.Fatal(live.OnAir)
	}
	folders, live.Call = map[string]string{}, newCall()
}
