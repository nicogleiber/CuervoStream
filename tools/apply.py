# Convierte el código de OBS Studio en CuervoStream.
# Uso: python tools/apply.py <carpeta de obs-studio recién descargada>
# Cada cambio exige encontrar el texto original: si OBS cambia, falla en voz alta.
import pathlib, re, shutil, sys

here = pathlib.Path(__file__).resolve().parent.parent
obs = pathlib.Path(sys.argv[1]).resolve()

def edit(rel, old, new, count=1):
    p = obs / rel
    s = p.read_text(encoding='utf-8')
    found = s.count(old)
    if found < 1 or (count and found != count):
        sys.exit(f'{rel}: esperaba {count or "al menos 1"} veces {old!r}, encontré {found}')
    p.write_text(s.replace(old, new), encoding='utf-8', newline='')

# 1. Configuración aparte: no toca el OBS que ya esté instalado.
moved = 0
for folder in ('frontend', 'libobs'):
    for p in (obs / folder).rglob('*'):
        if p.suffix not in ('.c', '.cpp', '.h', '.hpp') or 'updater' in p.parts:
            continue
        s = p.read_bytes()
        # OBS_DATA_PATH "/obs-studio/" son archivos del programa, no configuración: se dejan.
        n = re.sub(rb'(?<!OBS_DATA_PATH )"(/?)obs-studio(?=["/])', rb'"\1cuervostream', s)
        if n != s:
            p.write_bytes(n)
            moved += 1
if not moved:
    sys.exit('no encontré las rutas de configuración')

# Un complemento puede pedir las salidas antes de que existan (con un aviso abierto durante el arranque): sin esto se cierra solo.
api = 'frontend/OBSStudioAPI.cpp'
for name in ('streaming', 'recording', 'replay_buffer', 'virtualcam'):
    head = f'obs_output_t *OBSStudioAPI::obs_frontend_get_{name}_output()\n{{\n'
    edit(api, head, head + '\tif (!main->outputHandler) {\n\t\treturn nullptr;\n\t}\n\n')

# 2. Se puede tener abierto junto con OBS.
win = 'frontend/utility/platform-windows.cpp'
edit(win, '"OBSStudioCore"', '"CuervoStreamCore"')
edit(win, '"OBSStudioPortable"', '"CuervoStreamPortable"')

# 3. Nunca actualizarse solo: traería el OBS oficial encima.
edit('frontend/obs-main.cpp', 'bool opt_disable_updater = false;', 'bool opt_disable_updater = true;')

# 4. Nombre.
main = 'frontend/widgets/OBSBasic.cpp'
edit(main, 'name << "OBS ";\n\tif (previewProgramMode) {\n\t\tname << "Studio ";\n\t}', 'name << "CuervoStream ";\n\tif (previewProgramMode) {\n\t\tname << "Studio ";\n\t}')
edit(main, 'name << "OBS " << App()->GetVersionString();', 'name << "CuervoStream " << App()->GetVersionString();')
edit('frontend/widgets/OBSBasic_SysTray.cpp', '"OBS Studio"', '"CuervoStream"', 0)
rc = 'frontend/cmake/windows/obs.rc.in'
edit(rc, '"FileDescription", "OBS Studio"', '"FileDescription", "CuervoStream"')
edit(rc, '"ProductName", "OBS Studio"', '"ProductName", "CuervoStream"')
cam = 'plugins/win-dshow/virtualcam-module/virtualcam-module.cpp'
edit(cam, 'L"OBS Virtual Camera"', 'L"CuervoStream Virtual Camera"', 0)
for lang in ('en-US', 'es-ES'):
    p = obs / f'frontend/data/locale/{lang}.ini'
    lines = p.read_text(encoding='utf-8').split('\n')
    # "Acerca de" sigue reconociendo a OBS Studio.
    lines = [l if l.startswith('About') else l.replace('OBS Studio', 'CuervoStream') for l in lines]
    p.write_text('\n'.join(lines), encoding='utf-8', newline='')

# 5. Tema propio, elegido por defecto.
shutil.copy(here / 'theme/Yami_Cuervo.ovt', obs / 'frontend/data/themes/')
edit('frontend/cmake/templates/ui-config.h.in', '"com.obsproject.Yami.Original"', '"com.obsproject.Yami.Cuervo"')

# 6. Iconos.
shutil.copy(here / 'brand/icon.ico', obs / 'frontend/cmake/windows/obs-studio.ico')
shutil.copy(here / 'brand/icon.png', obs / 'frontend/forms/images/obs.png')

# 7. Módulo de gráficos e invitados.
dest = obs / 'plugins/cuervostream'
shutil.copytree(here / 'plugin', dest, dirs_exist_ok=True)
exe = here / 'envivo.exe'
if not exe.exists():
    sys.exit('falta envivo.exe (go build en la carpeta envivo)')
(dest / 'data').mkdir(exist_ok=True)
shutil.copy(exe, dest / 'data/envivo.exe')
edit('plugins/CMakeLists.txt', 'check_obs_browser()\n\nadd_core_module', 'check_obs_browser()\n\nadd_core_module(cuervostream PLATFORMS WINDOWS)\n\nadd_core_module')
print(f'CuervoStream aplicado ({moved} archivos con rutas propias).')
