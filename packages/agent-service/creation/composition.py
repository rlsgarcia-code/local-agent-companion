"""Estudos de silhueta originais. Guia paramétrica explícita antes da otimização neural."""

import math
import random
from PIL import Image, ImageDraw, ImageOps

FORMAS = ("farol", "veleiro", "balão", "vaso", "margarida", "cogumelo", "caneca")
FUNDOS = ("penhasco", "montanha", "lago", "praia", "vale", "vulcão")


def guia(d, cores):
    """Organiza motivos do vocabulário local. O pedido registra essa etapa híbrida."""
    itens = [t for t in d["alvos"] if t in FORMAS]
    paisagem = next((t for t in d["alvos"] if t in FUNDOS), None)
    if not itens and not paisagem:
        return None
    if any(t not in FORMAS + FUNDOS for t in d["alvos"]):
        return None

    g = random.Random(d["seed"])
    noite = "noite" in d["instrucao"].casefold()
    d["guia"] = dict(
        algoritmo="silhuetas/1", figuras=itens, fundo=paisagem, noite=noite
    )
    tinta = "#193348"
    neve = "#fff1cb"
    tom = (
        cores[d["cores"][0]]
        if d["cores"]
        else g.choice(("#bd4933", "#258d90", "#de9137"))
    )
    papel = Image.new("RGB", (768, 768))
    pincel = ImageDraw.Draw(papel)
    ceu = ImageOps.colorize(
        Image.linear_gradient("L"),
        "#102434" if noite else "#82afb7",
        "#b18387" if noite else "#ffdfaa",
    )
    papel.paste(ceu.resize(papel.size))
    y = g.randint(436, 532)
    sol = g.randint(140, 628)
    pincel.ellipse((sol - 83, 68, sol + 83, 234), fill=neve)
    if paisagem or set(itens) & {"farol", "veleiro", "balão"}:
        for i, cor in enumerate(("#71969e", "#457380", "#235564")):
            picos = [(x, y + 77 * i - g.randint(26, 258)) for x in range(-56, 865, 115)]
            pincel.polygon(picos + [(820, 800), (-60, 800)], fill=cor)
        pincel.rectangle((0, y, 768, 768), fill="#16485e" if noite else "#34778a")
        for _ in range(57):
            x = g.randrange(755)
            z = g.randrange(y + 5, 763)
            pincel.line(
                (x, z, x + g.randrange(6, 104), z),
                fill=g.choice(("#7fa7aa", "#1a6179")),
                width=g.randint(2, 7),
            )
    else:
        pincel.rectangle((0, y + 84, 768, 768), fill="#556472")
    if not itens:
        pincel.polygon([(0, y), (385, 96), (768, y)], fill=tom)
        pincel.polygon([(385, 96), (768, y), (507, y)], fill=tinta)
    flor = "vaso" in itens and "margarida" in itens
    for i, t in enumerate(itens):
        x = (384 if len(itens) == 1 or flor else [220, 548][i]) + g.randint(-48, 48)
        if flor:
            x = 384
        if t == "farol":
            pincel.polygon(
                [(x - 226, 792), (x - 118, y - 58), (x + 97, y - 68), (x + 253, 790)],
                fill=tinta,
            )
            pincel.polygon(
                [
                    (x - 75, y - 38),
                    (x - 43, y - 298),
                    (x + 43, y - 298),
                    (x + 75, y - 38),
                ],
                fill=neve,
            )
            for h in (105, 216):
                w = 74 - h // 9
                pincel.polygon(
                    [
                        (x - w, y - h),
                        (x - w + 5, y - h - 43),
                        (x + w - 5, y - h - 43),
                        (x + w, y - h),
                    ],
                    fill=tom,
                )
            pincel.rectangle((x - 54, y - 375, x + 54, y - 290), fill=tinta)
            pincel.rectangle((x - 35, y - 359, x + 35, y - 308), fill="#ffc252")
            pincel.polygon(
                [(x - 74, y - 372), (x, y - 428), (x + 74, y - 372)], fill=tom
            )
            pincel.rectangle((x - 80, y - 302, x + 80, y - 282), fill=tinta)
        elif t == "veleiro":
            pincel.polygon(
                [(x - 139, y), (x + 164, y), (x + 113, y + 62), (x - 94, y + 62)],
                fill=tom,
            )
            pincel.polygon(
                [(x - 10, y - 326), (x - 10, y - 16), (x - 157, y - 16)], fill=neve
            )
            pincel.polygon(
                [(x + 4, y - 252), (x + 4, y - 16), (x + 159, y - 16)], fill=tinta
            )
        elif t == "balão":
            pincel.ellipse((x - 140, 94, x + 140, 380), fill=tom)
            pincel.ellipse((x - 63, 94, x + 63, 380), outline=neve, width=22)
            pincel.polygon([(x - 82, 345), (x + 82, 345), (x, 480)], fill=tom)
            pincel.rectangle((x - 32, 444, x + 32, 502), fill=tinta)
        elif t == "margarida":
            pincel.line((x, 211, x, 547), fill="#375540", width=16)
            for n in range(11):
                a = n * 2 * math.pi / 11
                cx, cy = x + int(86 * math.cos(a)), 214 + int(86 * math.sin(a))
                pincel.ellipse(
                    (cx - 40, cy - 40, cx + 40, cy + 40), fill=neve if flor else tom
                )
            pincel.ellipse((x - 56, 158, x + 56, 270), fill="#f29d2a")
        elif t == "vaso":
            pincel.ellipse((x - 139, 391, x + 139, 662), fill=tom)
            pincel.rectangle((x - 59, 334, x + 59, 480), fill=tom)
            pincel.ellipse((x - 65, 322, x + 65, 346), fill=tinta)
            pincel.arc((x - 112, 434, x + 114, 632), 0, 180, fill=neve, width=10)
        elif t == "cogumelo":
            pincel.rounded_rectangle((x - 60, 300, x + 60, 610), radius=55, fill=neve)
            pincel.pieslice((x - 195, 131, x + 195, 572), 180, 360, fill=tom)
            for offset in (-96, 0, 96):
                h = 218 + abs(offset) // 2
                pincel.ellipse(
                    (x + offset - 25, h - 25, x + offset + 25, h + 25), fill=neve
                )
        elif t == "caneca":
            pincel.ellipse((x + 47, 329, x + 217, 507), outline=tom, width=26)
            pincel.rounded_rectangle((x - 144, 272, x + 133, 588), radius=48, fill=tom)
            pincel.ellipse(
                (x - 144, 251, x + 133, 318), fill=tinta, outline=neve, width=14
            )
    return papel.resize((192, 192), Image.Resampling.LANCZOS)
