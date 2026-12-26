package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestSetTextOnlyChangesThatLine(t *testing.T) {
	defer func(d string) { dataDir = d }(dataDir)
	dataDir = t.TempDir()
	var p []map[string]any
	json.Unmarshal([]byte(`[{"id":"p","thirds":[{"id":"z","lines":[{"text":"a","bg":"#fff"},{"text":"b"}]}]}]`), &p)
	mu.Lock()
	old := state
	state.Profiles, state.Active = p, "p"
	mu.Unlock()
	defer func() { mu.Lock(); state = old; mu.Unlock() }()

	if setText("z", 2, "x") == nil || setText("z", -1, "x") == nil || setText("no", 0, "x") == nil {
		t.Fatal("aceptó una línea que no existe")
	}
	if err := setText("z", 0, strings.Repeat("ñ", 300)); err != nil {
		t.Log("guardar:", err)
	}
	line := p[0]["thirds"].([]any)[0].(map[string]any)["lines"].([]any)[0].(map[string]any)
	if len([]rune(line["text"].(string))) != 200 || line["bg"] != "#fff" {
		t.Fatal(line)
	}
}
