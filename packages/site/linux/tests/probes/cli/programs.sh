#!/bin/sh
# Ten programs from their release archives, unmodified, two or so of each build system, each built the way the pages say:
# init, then build. The blocks after a name are the "linux" block a developer had to write. Open each site with
# tests/orivon/open.mjs. ENV: SDK (orivon-sdk.js), ORIVON_LINUX_CACHE, OUT (where the projects go). Ubuntu's pool is
# the source; havoc is its GitHub default branch of the day (its hash is not pinned).
set -eu
: "${SDK:?the path of orivon-sdk.js}" "${OUT:?a folder for the projects}"
pool=http://archive.ubuntu.com/ubuntu/pool/universe
build () { # name url sha256 subfolder linux-block
  d="$OUT/$1"; mkdir -p "$d"; curl -fsSL -o "$OUT/$1.tar" "$2"
  [ "$3" = - ] || [ "$(sha256sum "$OUT/$1.tar" | cut -d' ' -f1)" = "$3" ] || { echo "not ok $1 archive changed"; return; }
  tar -xf "$OUT/$1.tar" -C "$d" --strip-components=1
  ( cd "$d/$4" && node "$SDK" init </dev/null >init.log 2>&1
    [ -z "$5" ] || node -e 'const f="orivon.json",j=JSON.parse(require("fs").readFileSync(f));j.linux=JSON.parse(process.argv[1]);require("fs").writeFileSync(f,JSON.stringify(j,null,2))' "$5"
    timeout -k 5 900 node "$SDK" build >build.log 2>&1 ) && echo "ok $1" || echo "not ok $1 see $d/$4/build.log"
}
build screen-message "$pool/s/screen-message/screen-message_0.26.orig.tar.gz" bc12a7b973844190c00a694d3fdc2327735b21d8b1231ec8ef66ba363ea98f37 . ''
build sopwith "$pool/s/sopwith/sopwith_2.5.0.orig.tar.gz" afef3efb49994aec6a37185bde97af46d7231a7bf18dfbc6d3c87251f3f9dd46 . ''
build cutemaze "$pool/c/cutemaze/cutemaze_1.3.2.orig.tar.gz" d5e3dc7e9a8434bd131dbc626ae03271154b3ecbdc0f1c29b55c13e4d90167cf . ''
build peg-e "$pool/p/peg-e/peg-e_1.3.2.orig.tar.gz" 720f0b1caeb1aa9556bc341ac1f6a4f393a908439f3112b46a5b8acf3b8947c6 . ''
build lxtask "$pool/l/lxtask/lxtask_0.1.10.orig.tar.xz" 2216df9bc4bb2d80733e788966512ac58c421e0a0a1ff85210f34a29d1eb4e2c . '{"build":{"configure":["--enable-gtk3"]}}'
build explosive-c4 "$pool/e/explosive-c4/explosive-c4_1.2.orig.tar.gz" 5d5887073ab0a46041acfbd3245fed8ac4e53b77d48f96bd6ab52cafb05cc7db src ''
build xaos "$pool/x/xaos/xaos_4.3.2.orig.tar.gz" 1fc08f282ffb6decb7aeadc344d47be77871f9734dc8f57cc13df857291d74ec . '{"build":{"program":"bin/xaos"}}'
build pipewalker "$pool/p/pipewalker/pipewalker_1.0.orig.tar.gz" 24232fdf71c7146f1621c461601b60bd6237d801e6403a5695be4d57419e1a21 . ''
build swappy https://codeload.github.com/jtheoof/swappy/tar.gz/v1.5.1 266fac289d4b903d80d44746044bafe8a8b663c6032be696c651ad390bcb1850 . ''  # start it with a picture: "args": ["-f", ...]
build havoc https://codeload.github.com/ii8/havoc/tar.gz/refs/heads/master - . ''
