package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCameraFile(t *testing.T) {
	defer func(d string) { dataDir = d }(dataDir)
	dataDir = t.TempDir()
	os.WriteFile(filepath.Join(dataDir, "camaras.json"), []byte(`{"camaras":[{"name":"Mi cámara"}]}`), 0o600)
	if err := writeCamera("", &rect{4, 4, 954, 1072}); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(filepath.Join(dataDir, "camara.json"))
	for _, s := range []string{`"source":"Mi cámara"`, `"active":true`, `"w":954`} {
		if !strings.Contains(string(b), s) {
			t.Fatal(string(b))
		}
	}
}

func TestCallFileUsesFirstDevices(t *testing.T) {
	defer func(d string) { dataDir = d }(dataDir)
	dataDir = t.TempDir()
	os.WriteFile(filepath.Join(dataDir, "camaras.json"), []byte(`{"camaras":[{"name":"Cam"}],"microfonos":[{"name":"Mic"}]}`), 0o600)
	if err := writeCall(callRequest{On: true, Room: "r", Stream: "s"}); err != nil || !onCall() {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(filepath.Join(dataDir, "llamada.json"))
	if !strings.Contains(string(b), `"source":"Cam"`) || !strings.Contains(string(b), `"mic":"Mic"`) {
		t.Fatal(string(b))
	}
}
