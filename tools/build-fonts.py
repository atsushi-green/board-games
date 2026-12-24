# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools[woff]"]
# ///
"""ソース中で使っている文字だけを抜き出した Web フォントを作る。

    uv run tools/build-fonts.py

画面の文言を足したり変えたりしたら回す（回し忘れても、足りない文字が端末の丸ゴシックで
出るだけで壊れはしない）。元のフォントは初回だけ Google Fonts から .cache/ に取ってくる。
"""

from pathlib import Path
from urllib.request import urlopen

from fontTools import subset

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache" / "fonts"
OUT = ROOT / "assets" / "fonts"
SOURCE = "https://raw.githubusercontent.com/google/fonts/main/ofl"
FONTS = {
    "DelaGothicOne": f"{SOURCE}/delagothicone/DelaGothicOne-Regular.ttf",
    "ZenMaruGothic-Bold": f"{SOURCE}/zenmarugothic/ZenMaruGothic-Bold.ttf",
}
# 名前の入力などで出てくるので、使っていなくても必ず入れる文字
ALWAYS = (
    "".join(map(chr, range(0x20, 0x7F)))
    + "".join(map(chr, range(0x3041, 0x3097)))
    + "".join(map(chr, range(0x30A1, 0x30FD)))
    + "、。・「」『』（）！？〜ー…×＋−→←↑↓▲▼●○％０１２３４５６７８９"
)


def used_characters() -> str:
    files = [ROOT / "index.html", *ROOT.glob("src/**/*.js"), *ROOT.glob("src/**/*.css"), *ROOT.glob("styles/*.css")]
    return "".join(sorted(set(ALWAYS + "".join(f.read_text(encoding="utf-8") for f in files))))


def main() -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    text = used_characters()
    for name, url in FONTS.items():
        original = CACHE / f"{name}.ttf"
        if not original.exists():
            with urlopen(url) as response:
                original.write_bytes(response.read())
        options = subset.Options(flavor="woff2", layout_features=["palt", "vert", "kern"])
        font = subset.load_font(str(original), options)
        subsetter = subset.Subsetter(options)
        subsetter.populate(text=text)
        subsetter.subset(font)
        target = OUT / f"{name}.woff2"
        subset.save_font(font, str(target), options)
        print(f"{target.relative_to(ROOT)}  {target.stat().st_size / 1024:.0f} KB（{len(text)}文字）")


if __name__ == "__main__":
    main()
