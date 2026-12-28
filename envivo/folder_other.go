//go:build !windows

package main

import "errors"

func pickFolder() (string, error) { return "", errors.New("escribí la ruta de la carpeta") }
