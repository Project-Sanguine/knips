#!/bin/sh
# Links the host for release packages: without this option it would need glibc 2.36 instead of 2.34.
for a in "$@"; do case $a in -c | -S | -E | -v | --version | -dumpmachine) exec clang "$@" ;; esac; done
exec clang "$@" -Wl,-z,nopack-relative-relocs
