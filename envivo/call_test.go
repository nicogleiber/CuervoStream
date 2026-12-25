package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestRemoteNeverGetsSecrets(t *testing.T) {
	var p []map[string]any
	json.Unmarshal([]byte(`[{"id":"a","call":{"enabled":true,"room":"SALA","password":"CLAVE","obs":{"password":"OBSCLAVE"},"guests":[{"name":"Ana","sid":"SECRETO"}]}}]`), &p)
	b, _ := json.Marshal(publicProfiles(p))
	for _, s := range []string{"SALA", "CLAVE", "SECRETO"} {
		if strings.Contains(string(b), s) {
			t.Fatal("se filtró", s, string(b))
		}
	}
	if !strings.Contains(string(b), "Ana") {
		t.Fatal(string(b))
	}
}
