"""Prisma · processamento independente do editor, com componentes verificados pelo instalador."""

from pathlib import Path
from functools import lru_cache
from PIL import Image, ImageFilter, ImageOps
import json
import math
import random


def exigir(cond, mensagem):
    if not cond:
        raise ValueError(mensagem)


def rede():
    import torch
    from torchvision.models import resnet18

    net = resnet18(weights=None)
    net.load_state_dict(
        torch.load(
            PASTA / "resnet18-f37072fd.pth", weights_only=True, map_location="cpu"
        )
    )
    return net.eval().requires_grad_(False)


def estudo(d, base, estilo, mascara, cancelado):
    """Síntese por maximização de ativações multiescala, com perda de estilo e composição."""
    import numpy as np
    import torch
    import torch.nn.functional as F
    from torchvision import __version__ as tv

    net = rede()
    d.update(
        torch=str(torch.__version__), torchvision=tv, algoritmo="ativacao-multiescala/2"
    )
    g = torch.Generator().manual_seed(d["seed"])
    indices = [TERMOS[k] for k in d["alvos"]]
    media = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
    desvio = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
    tamanho = (192, 192)
    if base is not None:
        w, h = base.size
        tamanho = (
            max(64, round(w * 192 / max(w, h))),
            max(64, round(h * 192 / max(w, h))),
        )

    def tensor(im):
        img = im.convert("RGB").resize(tamanho, Image.Resampling.LANCZOS)
        return torch.from_numpy(np.asarray(img, dtype="float32") / 255.0).permute(
            2, 0, 1
        )[None]

    def cor(rgb):
        return torch.tensor(list(bytes.fromhex(rgb[1:]))).view(1, 3, 1, 1) / 255.0

    def estilo_da(im):
        tracos = net.layer1(
            net.maxpool(net.relu(net.bn1(net.conv1((im - media) / desvio))))
        )
        return tracos.mean((2, 3)), tracos.std((2, 3))

    def ruído(escala):
        return torch.randn(1, 3, escala, escala, generator=g)

    estilo_alvo = estilo_da(tensor(estilo)) if estilo else None
    alvo_cor = cor(CORES[d["cores"][0]]) if d["cores"] else None
    from composition import guia

    desenho = None if base else guia(d, CORES)
    inicial = tensor(base or desenho) if (base or desenho) else media
    taxa = d["forca"] if base else 1.0
    entrada = inicial.expand(1, 3, tamanho[1], tamanho[0])
    selecao = 1.0
    if mascara is not None:
        m = mascara.resize(tamanho, Image.Resampling.BOX)
        selecao = torch.from_numpy(np.asarray(m, dtype="float32") / 255.0)[None, None]
        exigir(selecao.sum().item() > 0, "Amplie a região para a síntese neural.")

    def ampliar(x):
        return F.interpolate(
            x, size=tamanho[::-1], mode="bilinear", align_corners=False
        )

    detalhe = [(ruído(n) * 0.07).requires_grad_() for n in (10, 24, 60, 120, 192)]
    otimizador = torch.optim.Adam(detalhe, lr=0.045)

    def compor():
        pixels = sum(ampliar(x) for x in detalhe) / 3
        if desenho:
            pixels = 0.18 * torch.tanh(pixels * 2)
        elif base:
            pixels = 0.46 * torch.tanh(pixels * 2)
        return (entrada + pixels * taxa * selecao).clamp(0, 1)

    for passo in range(d["passos"]):
        exigir(not cancelado(), "Tentativa cancelada.")
        otimizador.zero_grad()
        x = compor()
        deslocamento = torch.randint(-6, 7, (2,), generator=g).tolist()
        amostra = x.roll(deslocamento, (2, 3))
        pred = net((amostra - media) / desvio)
        # Diferença em relação à média reduz o viés para padrões inespecíficos.
        perda = pred.mean() - (
            pred[0, indices].mean() if indices else pred.max() * 0.35
        )
        perda += (x[:, :, :, 1:] - x[:, :, :, :-1]).abs().mean() * 10
        perda += (x[:, :, 1:] - x[:, :, :-1]).abs().mean() * 10
        if base:
            perda += (x - entrada).square().mean() * 65
        if estilo_alvo:
            m, s = estilo_da(x)
            perda += (
                (m - estilo_alvo[0]).square() + (s - estilo_alvo[1]).square()
            ).mean() * 80
        if alvo_cor is not None:
            tom = (
                (x * selecao).sum((2, 3), keepdim=True) / selecao.sum().clamp_min(1)
                if mascara is not None
                else x.mean((2, 3), keepdim=True)
            )
            perda += (tom - alvo_cor).square().mean() * 65
        perda.backward()
        otimizador.step()
    resultado = compor().detach()
    d["pontuacao_alvo"] = (
        round(float(net((resultado - media) / desvio)[0, indices].mean()), 4)
        if indices
        else None
    )
    matriz = (resultado[0].permute(1, 2, 0).numpy() * 255).round().astype("uint8")
    imagem = Image.fromarray(matriz)
    if base:
        imagem = imagem.resize(base.size, Image.Resampling.LANCZOS)
        imagem.putalpha(base.getchannel("A"))
    return imagem.convert("RGBA")


@lru_cache(maxsize=1)
def carregar():
    from diffusers import (
        AutoencoderKL,
        UNet2DConditionModel,
        StableDiffusionPipeline,
        StableDiffusionImg2ImgPipeline,
        StableDiffusionInpaintPipeline,
        DPMSolverMultistepScheduler,
    )
    import torch
    from transformers import CLIPTokenizer, CLIPTextModel

    dispositivo = "mps" if torch.backends.mps.is_available() else "cpu"
    tipo = torch.float16 if dispositivo == "mps" else torch.float32
    opcoes = dict(
        variant="fp16", local_files_only=True, use_safetensors=True, torch_dtype=tipo
    )
    componentes = dict(
        unet=UNet2DConditionModel.from_pretrained(str(PASTA / "unet"), **opcoes),
        vae=AutoencoderKL.from_pretrained(str(PASTA / "vae"), **opcoes),
        text_encoder=CLIPTextModel.from_pretrained(
            str(PASTA / "text_encoder"),
            variant="fp16",
            dtype=tipo,
            local_files_only=True,
            use_safetensors=True,
        ),
        tokenizer=CLIPTokenizer.from_pretrained(
            str(PASTA / "tokenizer"), local_files_only=True
        ),
        safety_checker=None,
        feature_extractor=None,
        requires_safety_checker=False,
    )
    motores = {}
    for modo, classe in [
        ("texto", StableDiffusionPipeline),
        ("referência", StableDiffusionImg2ImgPipeline),
        ("máscara", StableDiffusionInpaintPipeline),
    ]:
        agenda = DPMSolverMultistepScheduler.from_pretrained(
            str(PASTA / "scheduler"), local_files_only=True
        )
        pipe = classe(**componentes, scheduler=agenda).to(dispositivo)
        pipe.set_progress_bar_config(disable=True)
        motores[modo] = pipe
    return motores, dispositivo


def gerar(d, base, mascara, cancelado):
    import torch

    motores, dispositivo = carregar()
    pipe = motores[d["modo"]]
    exigir(
        len(pipe.tokenizer(d["instrucao"], truncation=False).input_ids) <= 77,
        "Encurte a descrição para até 75 tokens do modelo.",
    )

    def passo(pipe, i, t, kwargs):
        exigir(not cancelado(), "Tentativa cancelada.")
        return kwargs

    w = h = 512
    d.update(
        dispositivo=dispositivo,
        precisao=str(pipe.unet.dtype),
        agenda=type(pipe.scheduler).__name__,
    )
    args = dict(
        prompt=d["instrucao"],
        generator=torch.Generator(device="cpu").manual_seed(d["seed"]),
        guidance_scale=d["guidance_scale"],
        num_inference_steps=d["passos"],
        callback_on_step_end=passo,
    )
    if base is not None:
        escala = 512 / max(base.size)
        w, h = [max(64, round(n * escala / 8) * 8) for n in base.size]
        args["strength"] = d["forca"]
        if mascara is None:
            args["image"] = base.convert("RGB").resize((w, h), Image.Resampling.LANCZOS)
    if mascara is not None:
        # A janela ampliada dá ao motor detalhe suficiente para áreas pequenas.
        d.update(margem=64, transicao=max(1, round(max(base.size) / 128)))
        args.update(
            image=base.convert("RGB"), mask_image=mascara, padding_mask_crop=d["margem"]
        )
        w = h = 512
    if base is None or mascara is not None:
        args.update(width=w, height=h)
    d.update(largura=w, altura=h)
    with torch.inference_mode():
        saida = pipe(**args).images[0].convert("RGBA")
    if base is not None:
        saida = saida.resize(base.size, Image.Resampling.LANCZOS)
        saida.putalpha(base.getchannel("A"))
    if mascara is not None:
        # Suavizar para dentro. O compositor do projeto recorta de novo a seleção exata.
        raio = d["transicao"]
        interior = mascara.filter(ImageFilter.MinFilter(2 * raio + 1))
        if interior.getbbox():
            borda = interior.filter(ImageFilter.GaussianBlur(raio))
            saida = Image.composite(saida, base, borda)
    return saida


def run(key, root, args, refs, mask):
    global PASTA, TERMOS, CORES
    PASTA = root / key
    base = Image.open(refs[0]).convert("RGBA") if refs else None
    if key == "study":
        config = json.loads(Path(__file__).with_name("study.json").read_text())
        TERMOS, CORES = config["TERMOS"], config["CORES"]
        return estudo(
            args,
            base,
            Image.open(refs[1]) if len(refs) > 1 else None,
            mask,
            lambda: False,
        )
    args["modo"] = "máscara" if mask else "referência" if base else "texto"
    return gerar(args, base, mask, lambda: False)
