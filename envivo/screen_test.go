package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestScreenAndFolders(t *testing.T) {
	dataDir = t.TempDir()
	dir := t.TempDir()
	for _, n := range []string{"b.mp3", "A.mp3", "c.txt"} {
		os.WriteFile(filepath.Join(dir, n), []byte("x"), 0o600)
	}
	folders = map[string]string{"music": dir}
	if l := mediaList("music"); len(l) != 2 || l[0] != "A.mp3" {
		t.Fatal(l)
	}
	for path, want := range map[string]int{"/folder/music/A.mp3": 200, "/folder/music/c.txt": 404, "/folder/music/../x": 404, "/folder/otra/A.mp3": 404} {
		w := httptest.NewRecorder()
		folderFile(w, httptest.NewRequest(http.MethodGet, path, nil))
		if w.Code != want {
			t.Error(path, w.Code)
		}
	}
	act("screen", "pausa", -1)
	mu.Lock()
	song, on := live.Screen.Song, live.Screen.On
	mu.Unlock()
	b, _ := os.ReadFile(filepath.Join(dataDir, "silencio.json"))
	if !on || song != "A.mp3" || string(b) == "" {
		t.Fatal(on, song, string(b))
	}
	act("music-end", "", -1, -5) // aviso viejo: no salta
	act("music-next", "", -1)
	act("music-next", "", -1)
	mu.Lock()
	song = live.Screen.Song
	mu.Unlock()
	if song != "A.mp3" {
		t.Fatal("la lista tiene que volver a empezar", song)
	}
	act("screen-off", "", -1)
}
