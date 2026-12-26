package main

import "testing"

func TestParseLink(t *testing.T) {
	ok := map[string][2]string{
		"https://youtube.com/shorts/dQw4w9WgXcQ?si=abc":                   {"youtube", "dQw4w9WgXcQ"},
		"https://youtu.be/dQw4w9WgXcQ":                                    {"youtube", "dQw4w9WgXcQ"},
		"https://www.tiktok.com/@a.b/video/6718335390845095173?is_copy=1": {"tiktok", "6718335390845095173"},
		"Mirá esto https://www.instagram.com/reel/C8FM6cbOG7v/?x=1":       {"instagram", "C8FM6cbOG7v"},
	}
	for link, want := range ok {
		k, id, err := parseLink(link)
		if err != nil || k != want[0] || id != want[1] {
			t.Error(link, k, id, err)
		}
	}
	for _, link := range []string{"", "https://evil.com/shorts/dQw4w9WgXcQ", "https://youtube.com/shorts/a\"b", "javascript:alert(1)"} {
		if _, _, err := parseLink(link); err == nil {
			t.Error("aceptó", link)
		}
	}
}

func TestVideoHidesAndRestoresThird(t *testing.T) {
	defer func(l Live) { live = l }(live)
	live.OnAir = "z1"
	if err := videoOn("https://youtu.be/dQw4w9WgXcQ", false, false, true); err != nil || live.OnAir != "" || !live.Video.On {
		t.Fatal(err, live.OnAir)
	}
	act("video-off", "", -1)
	if live.OnAir != "z1" || live.Video.On {
		t.Fatal(live.OnAir)
	}
}

func TestVideoLayoutIsKept(t *testing.T) {
	defer func(l Live) { live = l }(live)
	act("video-layout", "mitades", -1)
	act("video-layout", "cualquiera", -1)
	if err := videoOn("https://youtu.be/dQw4w9WgXcQ", false, false, false); err != nil || live.Video.Layout != "mitades" {
		t.Fatal(err, live.Video.Layout)
	}
}
