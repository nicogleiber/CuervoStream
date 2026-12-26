package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSameSettingsHoweverItIsOpened(t *testing.T) {
	exeDir, appData := t.TempDir(), t.TempDir()
	os.MkdirAll(filepath.Join(exeDir, "datos", "media"), 0o700)
	os.WriteFile(filepath.Join(exeDir, "datos", "datos.json"), []byte("viejo"), 0o600)
	want := filepath.Join(appData, "cuervostream", "plugin_config", "cuervostream", "datos")
	if got := chooseDataDir("windows", exeDir, appData, ""); got != want {
		t.Fatal(got)
	}
	if b, _ := os.ReadFile(filepath.Join(want, "datos.json")); string(b) != "viejo" {
		t.Fatal("no trajo la configuración", string(b))
	}
	os.WriteFile(filepath.Join(want, "datos.json"), []byte("nuevo"), 0o600)
	chooseDataDir("windows", exeDir, appData, "")
	if b, _ := os.ReadFile(filepath.Join(want, "datos.json")); string(b) != "nuevo" {
		t.Fatal("pisó la configuración", string(b))
	}
}
