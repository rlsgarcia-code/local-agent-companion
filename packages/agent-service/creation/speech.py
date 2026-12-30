"""Eco · fala, restauração, separação e transcrição com pesos locais."""

import numpy as np
import mlx.core as mx
from pathlib import Path


def progress(label):
    print(label, flush=True)


def run(name, folder, options, source, writer, reader):
    global motor, pasta, req, fonte, publish, samples
    motor, pasta, req, fonte, publish, samples = (
        {"kokoro": "kokoro", "qwen-tts": "qwen"}.get(name, name),
        folder,
        options,
        source,
        writer,
        reader,
    )
    if motor in ("qwen", "kokoro"):
        return tts()
    if motor == "whisper":
        return transcrever()
    if motor == "df":
        from mlx_audio.sts.models.deepfilternet import DeepFilterNetModel

        model = DeepFilterNetModel.from_pretrained(str(pasta), version=3)
        publish("Voz restaurada", model.enhance_array(samples(fonte, 48000)), 48000)
    if motor == "separar":
        return separar()


def tts():
    if motor == "kokoro":
        import os
        import espeakng_loader

        os.environ["ESPEAK_DATA_PATH"] = espeakng_loader.get_data_path()
        from phonemizer.backend.espeak.wrapper import EspeakWrapper

        EspeakWrapper.set_library(espeakng_loader.get_library_path())
        EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
    from mlx_audio.tts.utils import load

    modelo = load(str(pasta))
    for i in range(req["quantidade"]):
        progress("Interpretando a fala " + str(i + 1))
        mx.random.seed(req["semente"] + i)
        opcoes = {"text": req["texto"], "voice": req["voz"], "speed": req["velocidade"]}
        if motor == "kokoro":
            opcoes["lang_code"] = "p"
        else:
            opcoes.update(
                lang_code=req["idioma"], instruct=req["direcao"], max_tokens=500
            )
        trechos = list(modelo.generate(**opcoes))
        if not trechos:
            raise ValueError("Não há material falado.")
        publish(
            req["personagem"] + " · " + str(i + 1),
            np.concatenate([np.asarray(s.audio).reshape(-1) for s in trechos]),
            trechos[0].sample_rate,
        )


def separar():
    from mlx_audio_separator.hf_mel_roformer import load_local_model, load_model_data

    meta = load_model_data(pasta)
    modelo = load_local_model(pasta, meta)
    taxa = meta["audio"]["sample_rate"]
    progress("Separando voz e fundo")
    y = samples(fonte, taxa)
    # Processar janelas com sobreposição e margens de contexto.
    estimada = np.empty_like(y)
    passo = 4 * taxa
    margem = 2 * taxa
    for i in range(0, len(y), passo):
        pedaco = y[max(0, i - margem) : i + passo + margem]
        x = np.pad(pedaco, (max(0, margem - i), max(0, i + passo + margem - len(y))))
        resultado = modelo(mx.array(np.tile(x, (1, 2, 1))))
        bruto = np.asarray(resultado).squeeze()
        if bruto.ndim == 2:
            bruto = bruto.mean(axis=0)
        ate = min(i + passo, len(y))
        estimada[i:ate] = bruto[margem : margem + ate - i]
    publish("Voz isolada", estimada, taxa)
    # A diferença é calculada no domínio PCM da biblioteca, após a conversão de taxa.
    return dict(separacao="voz e residual PCM · 48 kHz")


def transcrever():
    import mlx_whisper

    progress("Transcrevendo com tempos de palavras")
    resultado = mlx_whisper.transcribe(
        samples(fonte, 16000),
        path_or_hf_repo=str(pasta),
        language=req.get("idioma") or None,
        word_timestamps=True,
        verbose=None,
        temperature=0.0,
        condition_on_previous_text=False,
    )
    segmentos = []
    for s in resultado["segments"]:
        palavras = [
            dict(
                texto=w["word"],
                de=round(w["start"] * 48000),
                ate=round(w["end"] * 48000),
            )
            for w in s.get("words", [])
        ]
        frase = s["text"].strip()
        if frase:
            segmentos.append(
                dict(
                    de=round(s["start"] * 48000),
                    ate=round(s["end"] * 48000),
                    texto=frase,
                    original=frase,
                    palavras=palavras,
                )
            )
    if not segmentos:
        raise ValueError("Nenhuma frase detectada. Confira o som selecionado.")
    return dict(segmentos=segmentos, idioma=resultado["language"])
