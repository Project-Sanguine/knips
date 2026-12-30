"""Presses real keys on an X server, for shortcuts that belong to the browser: python3 -I keys.py :90

Reads lines: "focus NAME" gives the first window whose class contains NAME the keyboard, "key alt+shift+k"
presses the keys. Answers with the time in milliseconds right before the last key went down, or "no".
With "clipboard" as second argument it instead prints the time of every change of the clipboard.
"""
import ctypes, sys, time

x = ctypes.CDLL("libX11.so.6")
test = ctypes.CDLL("libXtst.so.6")
x.XOpenDisplay.restype = ctypes.c_void_p
for name, args in {
    "XOpenDisplay": [ctypes.c_char_p], "XDefaultRootWindow": [ctypes.c_void_p], "XStringToKeysym": [ctypes.c_char_p],
    "XKeysymToKeycode": [ctypes.c_void_p, ctypes.c_ulong], "XSync": [ctypes.c_void_p, ctypes.c_int], "XFree": [ctypes.c_void_p],
    "XSetInputFocus": [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong], "XRaiseWindow": [ctypes.c_void_p, ctypes.c_ulong],
    "XQueryTree": [ctypes.c_void_p, ctypes.c_ulong] + [ctypes.c_void_p] * 4, "XGetClassHint": [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_void_p],
    "XGetWindowAttributes": [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_void_p],
}.items():
    getattr(x, name).argtypes = args
x.XDefaultRootWindow.restype = ctypes.c_ulong
x.XStringToKeysym.restype = ctypes.c_ulong
test.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
HANDLER = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p)
ignore = HANDLER(lambda *_: 0)  # A window may close at any time.
x.XSetErrorHandler(ignore)
display = x.XOpenDisplay(sys.argv[1].encode())
if not display:
    sys.exit("no display")

if sys.argv[2:] == ["clipboard"]:
    fixes = ctypes.CDLL("libXfixes.so.3")
    fixes.XFixesSelectSelectionInput.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_ulong, ctypes.c_ulong]
    x.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
    x.XInternAtom.restype = ctypes.c_ulong
    x.XNextEvent.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
    first, error = ctypes.c_int(), ctypes.c_int()
    fixes.XFixesQueryExtension(ctypes.c_void_p(display), ctypes.byref(first), ctypes.byref(error))
    fixes.XFixesSelectSelectionInput(display, x.XDefaultRootWindow(display), x.XInternAtom(display, b"CLIPBOARD", 0), 1)
    event = (ctypes.c_long * 24)()
    while True:
        x.XNextEvent(display, event)
        print(time.time() * 1000, flush=True)


class Hint(ctypes.Structure):
    _fields_ = [("name", ctypes.c_char_p), ("group", ctypes.c_char_p)]


def windows():
    root, parent, children, count = ctypes.c_ulong(), ctypes.c_ulong(), ctypes.POINTER(ctypes.c_ulong)(), ctypes.c_uint()
    x.XQueryTree(display, x.XDefaultRootWindow(display), *map(ctypes.byref, (root, parent, children, count)))
    found = [children[i] for i in range(count.value)]
    x.XFree(children)
    return found


def focus(name):
    for window in windows():
        hint, attributes = Hint(), (ctypes.c_int * 64)()
        if not x.XGetClassHint(display, window, ctypes.byref(hint)) or name not in f"{hint.name} {hint.group}".lower():
            continue
        x.XGetWindowAttributes(display, window, attributes)
        if attributes[2] < 300 or attributes[3] < 300:  # a helper window
            continue
        x.XRaiseWindow(display, window)
        x.XSetInputFocus(display, window, 2, 0)
        x.XSync(display, 0)
        return True
    return False


NAMES = {"alt": b"Alt_L", "shift": b"Shift_L", "ctrl": b"Control_L"}
for line in sys.stdin:
    what, _, rest = line.strip().partition(" ")
    if what == "focus":
        print("yes" if focus(rest) else "no", flush=True)
    elif what == "click":
        px, py = map(int, rest.split())
        test.XTestFakeMotionEvent(ctypes.c_void_p(display), -1, px, py, ctypes.c_ulong(0))
        x.XSync(display, 0)
        time.sleep(0.05)
        for down in (1, 0):
            test.XTestFakeButtonEvent(ctypes.c_void_p(display), 1, down, ctypes.c_ulong(0))
        x.XSync(display, 0)
        print(time.time() * 1000, flush=True)
    elif what == "key":
        codes = [x.XKeysymToKeycode(display, x.XStringToKeysym(NAMES.get(key, key.encode()))) for key in rest.split("+")]
        for code in codes[:-1]:
            test.XTestFakeKeyEvent(display, code, 1, 0)
        start = time.time() * 1000
        test.XTestFakeKeyEvent(display, codes[-1], 1, 0)
        x.XSync(display, 0)
        for code in reversed(codes):
            test.XTestFakeKeyEvent(display, code, 0, 0)
        x.XSync(display, 0)
        print(start, flush=True)
