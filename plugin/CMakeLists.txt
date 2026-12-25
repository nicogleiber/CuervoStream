cmake_minimum_required(VERSION 3.28...3.30)

find_package(Qt6 REQUIRED Widgets)

add_library(cuervostream MODULE)
add_library(OBS::cuervostream ALIAS cuervostream)

target_sources(cuervostream PRIVATE cuervostream.cpp launcher.cpp launcher.hpp)

target_link_libraries(cuervostream PRIVATE OBS::libobs OBS::frontend-api OBS::browser-panels Qt::Widgets ws2_32)

set_target_properties_obs(cuervostream PROPERTIES FOLDER plugins PREFIX "")
