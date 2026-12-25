# CuervoStream

Programa de transmisión en vivo basado en [OBS Studio](https://github.com/obsproject/obs-studio),
con gráficos (zócalos, logos, reloj, carteles) e invitados incorporados.

No es un producto del proyecto OBS ni está respaldado por ellos. Licencia GPL v2 o posterior.
`envivo/web/qrcode.js`: qrcode-generator, de Kazuhiko Arase (MIT).

## Compilar

En GitHub: pestaña **Actions** > **Compilar CuervoStream (Windows)** > **Run workflow**.
Al terminar, el programa queda en **Artifacts**.

## Qué hay

- `tools/apply.py`: los cambios sobre OBS. Para pasar a otra versión, cambiá `OBS_VERSION` en el workflow.
- `plugin/`: módulo que arranca los gráficos y suma el panel y la capa a OBS.
- `envivo/`: gráficos e invitados (Go y web).
- `theme/`, `brand/`: aspecto. El logo es `brand/logo.svg`; si lo cambiás, corré `python tools/make_icons.py`.
