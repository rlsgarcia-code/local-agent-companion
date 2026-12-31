"""Órbita · adaptadores offline do Wan, LTX e Depth, sem projeto do editor."""

import sys
from pathlib import Path


def progress(label, **kw):
    print(label, flush=True)


def executar_wan(config, imagem, destino, raiz):
    from mlx_video.models.wan_2 import generate as wan
    import mlx.core as mx
    from transformers import AutoTokenizer

    # O código do provedor pede um nome do Hub. Resolver só o vocabulário da revisão recebida.
    carregar = AutoTokenizer.from_pretrained

    def local(nome, **opcoes):
        if nome != "google/umt5-xxl":
            raise ValueError(f"Vocabulário fora do conjunto aprovado: {nome}")
        return carregar(str(raiz / "wan" / nome), local_files_only=True)

    AutoTokenizer.from_pretrained = local
    # A revisão convertida guarda o UMT5 em BF16. Buscar só as linhas usadas
    # do vocabulário e fazer a mesma conta FP32 do provedor, um bloco por vez.
    from mlx_video.models.wan_2.text_encoder import T5SelfAttentionBlock, T5LayerNorm
    from safetensors import safe_open
    import torch

    class TextoPorBloco:
        def __init__(self, caminho, config):
            self.caminho = caminho
            self.config = config

        def __call__(self, ids, mask=None):
            config = self.config
            with safe_open(str(self.caminho), framework="pt", device="cpu") as fonte:
                tabela = fonte.get_tensor("token_embedding.weight")
                vetores = tabela[torch.tensor(ids.tolist(), dtype=torch.long)].float()
                x = mx.array(vetores.numpy())
                del tabela, vetores
                for i in range(config.t5_num_layers):
                    bloco = T5SelfAttentionBlock(
                        config.t5_dim,
                        config.t5_dim_attn,
                        config.t5_dim_ffn,
                        config.t5_num_heads,
                        config.t5_num_buckets,
                        False,
                    )
                    prefixo = f"blocks.{i}."
                    tensores = [
                        (
                            k[len(prefixo) :],
                            mx.array(fonte.get_tensor(k).float().numpy()),
                        )
                        for k in fonte.keys()
                        if k.startswith(prefixo)
                    ]
                    bloco.load_weights(tensores, strict=True)
                    x = bloco(x, mask=mask, pos_bias=None)
                    mx.eval(x)
                    del bloco, tensores
                    if (i + 1) % 6 == 0:
                        progress(
                            f"Texto · camada {i + 1}/{config.t5_num_layers}",
                            pico_mlx=mx.get_peak_memory(),
                        )
                norm = T5LayerNorm(config.t5_dim)
                norm.weight = mx.array(fonte.get_tensor("norm.weight").float().numpy())
                fim = norm(x)
                mx.eval(fim)
                return fim

    torch.set_num_threads(3)
    wan.load_t5_encoder = TextoPorBloco
    # Materializar a saída de cada camada limita a quantidade de ativações Metal
    # vivas ao mesmo tempo. Os cálculos de atenção e os pesos seguem no provedor.
    from mlx_video.models.wan_2.transformer import WanAttentionBlock

    executar_bloco = WanAttentionBlock.__call__

    def avaliar_bloco(bloco, *args, **opcoes):
        saida = executar_bloco(bloco, *args, **opcoes)
        mx.eval(saida)
        return saida

    WanAttentionBlock.__call__ = avaliar_bloco
    carregar_modelo = wan.load_wan_model

    def pesos(*args, **kwargs):
        progress(
            "Carregando transformador",
            pico_mlx=mx.get_peak_memory(),
            ativos_mlx=mx.get_active_memory(),
        )
        rede = carregar_modelo(*args, **kwargs)
        mx.eval(rede.parameters())
        mx.synchronize()
        progress(
            "Pesos carregados",
            pico_mlx=mx.get_peak_memory(),
            ativos_mlx=mx.get_active_memory(),
        )
        return rede

    wan.load_wan_model = pesos

    def etapas(sequencia, **kwargs):
        for i in sequencia:
            progress(
                "Inferência",
                passo=i,
                passos=len(sequencia),
                pico_mlx=mx.get_peak_memory(),
            )
            yield i
        mx.synchronize()
        progress("Decodificação", passo=len(sequencia), passos=len(sequencia))

    wan.tqdm = etapas
    progress("Só texto" if imagem is None else "Texto e quadro")
    pasta = "wan-mlx-q8" if config.get("dit_q8") else "wan-mlx"
    wan.generate_video(
        model_dir=str(raiz / "wan"),
        prompt=config["instrucao"],
        negative_prompt=config["negativo"]
        if config.get("so_texto")
        else config["negativo"] or None,
        image=imagem,
        width=config["largura"],
        height=config["altura"],
        num_frames=config["quadros_modelo"],
        steps=config["passos"],
        guide_scale=config["guia"],
        seed=config["seed"],
        output_path=destino,
        scheduler="unipc",
        tiling="aggressive",
        no_compile=True,
    )


def render(config, imagem, destino, raiz, guia, final=None):
    if final and (not imagem or guia or config["family"] != "ltx"):
        raise ValueError("Use duas imagens no LTX sem guia de profundidade.")
    if config["family"] == "wan":
        return executar_wan(config, imagem, destino, raiz)
    if guia:
        from ltx_pipelines_mlx.ic_lora import ICLoraPipeline

        import hashlib
        import json
        import mlx.core as mx
        import time

        def sha(arquivo):
            with Path(arquivo).open("rb") as stream:
                return hashlib.file_digest(stream, "sha256").hexdigest()

        inicio = time.monotonic()
        controle = [(str(guia), config.get("controle", 1.0))]
        adaptadores = [(str(raiz / "union" / "union.safetensors"), config.get("adapterScale",1.0))]
        modelo = ICLoraPipeline(
            model_dir=str(raiz / "ltx"),
            lora_paths=adaptadores,
            low_memory=True,
            low_ram_streaming=True,
        )
        modelo.generate_audio = False
        registro = {
            "revision": config.get("revision"),
            "operation": "union", "guide": sha(guia), "first": sha(imagem),
            "adapter": sha(adaptadores[0][0]), "strength": controle[0][1],
            "adapterStrength": adaptadores[0][1], "passes": 1,
            "frames": config["quadros_modelo"], "fps": 24,
            "camera": config["camera"], "roles": config["papeis"],
            "prompt": config["instrucao"], "seed": config["seed"],
        }
        if config.get("digest") and registro["guide"] != config["digest"]:
            raise ValueError("O controle recortado diverge da entrada esperada.")

        images = [(imagem, 0, 1.0)]
        if config.get("reference"):
            from ltx_pipelines_mlx.utils.types import ImageConditioningInput

            target = config["quadros_modelo"] - 1
            reference = config["reference"]
            images.append(ImageConditioningInput.guide(reference, target, 1.0, crf=0))
            registro["reference"] = dict(frame=target, sha256=sha(reference))
        modelo.generate_and_save(
            prompt=config["instrucao"],
            output_path=destino,
            video_conditioning=controle,
            images=images,
            height=config["altura"],
            width=config["largura"],
            num_frames=config["quadros_modelo"],
            frame_rate=24,
            seed=config["seed"],
            single_stage=True,
        )
        if config.get("reference") and sha(reference) != registro["reference"]["sha256"]:
            raise ValueError("A referência de continuidade mudou durante a inferência.")
        if sha(guia) != registro["guide"] or sha(imagem) != registro["first"]:
            raise ValueError("A condição mudou durante o processamento.")
        registro.update(seconds=round(time.monotonic()-inicio, 3),
                        peakMlxBytes=mx.get_peak_memory(), generated=sha(destino))
        Path("control.json").write_text(json.dumps(registro, ensure_ascii=False, indent=2))
        return
    from ltx_pipelines_mlx import cli

    sys.argv = [
        "ltx-2-mlx",
        "a2v" if config.get("audio") else "generate",
        "--distilled",
        "--model",
        str(raiz / "ltx"),
        "--prompt",
        " " + config["instrucao"] if config["instrucao"].startswith("-") else config["instrucao"],
        "--seed",
        str(config["seed"]),
        "--width",
        str(config["largura"]),
        "--height",
        str(config["altura"]),
        "--frames",
        str(config["quadros_modelo"]),
        "--frame-rate",
        "24",
        *(
            ["--audio", config["audio"]]
            if config.get("audio")
            else [
                *([] if config.get("som") else ["--no-audio"]),
                "--tile-frames", str(config["blocos_tempo"]),
                "--tile-spatial", str(config["blocos_espaco"]),
            ]
        ),
        "--low-ram",
        "--output",
        destino,
    ]
    beats = config.get("beats") or ()
    # MLX rounds automatic lengths up, which can starve the last action.
    if beats:
        slots, extra = divmod(1 + (config["quadros_modelo"] - 1) // 8, len(beats))
    for i, beat in enumerate(beats):
        sys.argv.extend(["--segment", " " + beat, str(slots + int(i < extra))])
    if imagem is not None:
        sys.argv.extend(["--image", imagem, "0", "1.0"])

    if config.get("pose"):
        frame, strength = config["pose"]
        sys.argv.extend(["--image", "pose.png", str(frame), str(strength), "guide"])
    if final:
        sys.argv.extend(["--image", final, "last", "1.0", "guide"])

    cli.main()


def depth(pasta, trecho, destino, total, guarda, ffmpeg, w, h):
    import numpy as np
    import torch
    import subprocess
    from transformers import DepthAnythingForDepthEstimation, AutoImageProcessor
    from PIL import Image
    import time

    inicio = time.perf_counter()
    FFMPEG = ffmpeg
    leitor = AutoImageProcessor.from_pretrained(
        pasta, local_files_only=True, use_fast=False
    )
    rede = DepthAnythingForDepthEstimation.from_pretrained(
        pasta, local_files_only=True, use_safetensors=True
    ).eval()
    alvo = "mps" if torch.backends.mps.is_available() else "cpu"
    rede.to(alvo)
    video = trecho
    if not (
        0 < w * h <= 1280 * 704
        and total in range(8, 2161)
        and guarda in (0, 1)
        and (total + guarda - 1) % 8 == 0
    ):
        raise ValueError("Confira o intervalo de profundidade.")
    # Normalize once across the whole guide without keeping 90s of RGB/depth in RAM.
    import tempfile

    backing = tempfile.TemporaryFile(dir=Path(destino).parent)
    linhas = np.memmap(backing, dtype="float32", mode="w+", shape=(total, h, w))
    with subprocess.Popen(
        [
            FFMPEG,
            "-nostdin",
            "-v",
            "error",
            "-protocol_whitelist",
            "file",
            "-i",
            str(video),
            "-an",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "pipe:1",
        ],
        stdout=subprocess.PIPE,
    ) as dec:
        with torch.inference_mode():
            for idx in range(total):
                quadro = Image.frombytes("RGB", (w, h), dec.stdout.read(3 * w * h))
                tensor = leitor(
                    images=quadro,
                    return_tensors="pt",
                    size={"height": 266, "width": 266},
                )["pixel_values"]
                z = rede(pixel_values=tensor.to(alvo)).predicted_depth
                linhas[idx] = (
                    torch.nn.functional.interpolate(
                        z[:, None].cpu(),
                        size=(h, w),
                        mode="bilinear",
                        align_corners=False,
                    )[0, 0]
                    .numpy()
                )
                if not np.isfinite(linhas[idx]).all():
                    raise ValueError("Profundidade inválida.")
        if dec.stdout.read(1) or dec.wait():
            raise ValueError("Duração diferente da autorizada.")
    passo = max(1, (total + 119) // 120)
    baixo, alto = np.percentile(linhas[::passo, ::4, ::4], [1, 99])
    if alto <= baixo:
        raise ValueError("Sem profundidade distinguível.")
    with subprocess.Popen(
        [
            FFMPEG,
            "-v",
            "error",
            "-nostdin",
            "-n",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "gray",
            "-s",
            f"{w}x{h}",
            "-framerate",
            "24",
            "-i",
            "pipe:0",
            "-an",
            "-c:v",
            "libx264",
            "-crf",
            "8",
            "-pix_fmt",
            "yuv420p",
            str(destino),
        ],
        stdin=subprocess.PIPE,
    ) as enc:
        for i in range(total + guarda):
            z = linhas[min(i, total - 1)]
            enc.stdin.write(
                np.clip((z - baixo) * (255 / (alto - baixo)), 0, 255)
                .astype("uint8")
                .tobytes()
            )
        enc.stdin.close()
        if enc.wait():
            raise ValueError("Confira a codificação do controle.")


def edges(clip, destination, frames, ffmpeg, width, height):
    """Extract the actual edge guide from the authorized silent interval at 24 fps."""
    import cv2
    import numpy as np
    import subprocess

    if not 8 <= frames <= 2160 or width * height > 1280 * 704:
        raise ValueError("Confira os limites do controle Canny.")
    cv2.setNumThreads(1)
    with subprocess.Popen(
        [ffmpeg, "-nostdin", "-v", "error", "-protocol_whitelist", "file",
         "-i", str(clip), "-an", "-pix_fmt", "gray", "-f", "rawvideo", "pipe:1"],
        stdout=subprocess.PIPE,
    ) as decoder, subprocess.Popen(
        [ffmpeg, "-nostdin", "-n", "-v", "error", "-f", "rawvideo",
         "-pix_fmt", "gray", "-s", f"{width}x{height}", "-framerate", "24",
         "-i", "pipe:0", "-an", "-c:v", "libx264", "-crf", "8",
         "-pix_fmt", "yuv420p", str(destination)],
        stdin=subprocess.PIPE,
    ) as encoder:
        try:
            for _ in range(frames):
                frame = decoder.stdout.read(width * height)
                if len(frame) != width * height:
                    raise ValueError("Faltam quadros na referência de contornos.")
                gray = np.frombuffer(frame, dtype=np.uint8).reshape(height, width)
                edges = cv2.Canny(cv2.GaussianBlur(gray, (5, 5), 1.0), 80, 160)
                encoder.stdin.write(edges.tobytes())
            if decoder.stdout.read(1) or decoder.wait():
                raise ValueError("Duração do controle diferente da autorizada.")
            if frames % 8 == 0:
                encoder.stdin.write(edges.tobytes())
            encoder.stdin.close()
            if encoder.wait():
                raise ValueError("Codificação do guia Canny falhou.")
        except BaseException:
            decoder.kill()
            encoder.kill()
            raise
