#pragma once
#include <string>

// Arranca envivo.exe (rutas en UTF-8) y espera a que responda. El proceso muere junto con el programa.
bool StartGraphics(const std::string &exe, const std::string &dataDir);
void StopGraphics();
bool GraphicsUp(); // true cuando el programa de los gráficos ya atiende
