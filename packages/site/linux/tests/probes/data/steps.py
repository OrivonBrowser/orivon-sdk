"""Writes the steps of each probe into the folder given: steps.py <out>."""
import json, os, sys

OUT = sys.argv[1]

def save(name, steps):
    with open(os.path.join(OUT, name + ".json"), "w") as f:
        json.dump(steps, f)

def expect(text, limit=90000):
    return {"type": "expect", "text": text, "limit": limit}

def sleep(ms):
    return {"type": "sleep", "ms": ms}

def move(x, y=300):
    return {"type": "move", "x": x, "y": y}

def key(k):
    return {"type": "key", "key": k}

def click(x, y=300):
    return {"type": "click", "x": x, "y": y}

save("data", [expect("data done"), sleep(200)])

def drag(k, to=200, mid=(), wait=()):
    return [click(100), sleep(300), key(k), expect("obs %s ready" % k), move(100), sleep(200), {"type": "down"}, sleep(300), move(150), sleep(200), *mid,
            move(to), sleep(300), move(to + 5), sleep(300), *wait, {"type": "up"}, sleep(900)]

START = [expect("dnd ready", 60000), sleep(500)]
save("dnd1", START + [s for k in "12345608" for s in drag(k)] + drag("7"))
# dropped on nothing, Escape in the middle, a second window that appears under the pointer
save("dnd2", START + drag("1", 700) + drag("2", mid=[key("Escape"), sleep(300)])
     + drag("9", wait=[sleep(4000), move(210), sleep(1500), move(212), sleep(1500)]))

# The files of the computer that are dropped: made anew here, read back by the person afterwards.
FILES = os.path.join(OUT, "files")
os.makedirs(os.path.join(FILES, "many"), exist_ok=True)
os.makedirs(os.path.join(FILES, "folder"), exist_ok=True)
ORIGINAL = b"original content of the file\n"
NAMES = ["a b.trunc.txt", "#hash%.tmp.txt", "q\"uote's.map.txt", "emoji \U0001F600 \u00e9.append.txt", "plain.txt", "empty.txt",
         "percent%20name.trunc", "x" * 251 + ".txt"]
def write(name, data):
    path = os.path.join(FILES, name)
    with open(path, "wb") as f:
        f.write(data)
    return path

full = [write(n, b"" if n == "empty.txt" else ORIGINAL) for n in NAMES]
many = [write("many/f%02d.txt" % i, b"file %d\n" % i) for i in range(50)]
write("folder/inside.txt", ORIGINAL)

def drop(files, n):
    return [{"type": "drop", "x": 300, "y": 300, "files": files}, expect("dropped %d" % n, 60000), sleep(500)]

save("drop", [expect("drop ready"), sleep(500)] + drop(full, 1) + drop(many, 2)
     + drop([os.path.join(FILES, "folder"), os.path.join(FILES, "plain.txt")], 3) + [key("r"), expect("key done 19", 60000)])

def copy(k):
    return [key("Control+%d" % k), expect("copied %d" % k), sleep(1500), {"type": "copy"}]

def paste(text):
    return [{"type": "paste", "text": text}, sleep(1500)]

V = [key("Control+v"), sleep(1500)]
save("page", [expect("page ready"), click(400), sleep(500)] + copy(1) + V + paste("from outside\nsecond line") + paste("")
     + paste("crlf\r\nfrom\r\nwindows \U0001F600") + copy(2) + V + copy(5) + V + copy(4) + V + paste("z" * 10000)
     + copy(6) + V + copy(7) + V
     # at once after a copy, before the browser's clipboard has it
     + [key("Control+3"), key("Control+v"), sleep(8000), {"type": "copy"}])
