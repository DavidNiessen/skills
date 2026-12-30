"""Extract blind, section-level observations from local audio for a DJ to judge."""

import argparse
import json
from pathlib import Path

import numpy as np
import soundfile as sf


SECTION = 12  # seconds


def attacks(magnitude):
    """Approximate new attacks from positive spectral changes every 20 ms."""
    flux = np.linalg.norm(np.maximum(0, np.diff(magnitude, axis=0)), axis=1)
    level = np.linalg.norm(magnitude, axis=1).max()
    peaks = np.zeros_like(flux)
    if not level:
        return peaks
    gate = max(0.10 * level, 1.6 * np.median(flux))
    for pos in np.flatnonzero(flux > gate):
        area = slice(max(0, pos - 3), pos + 4)
        if flux[pos] == flux[area].max() and not peaks[area].any():
            peaks[pos] = flux[pos]
    return peaks


def describe(block, rate):
    # Sum channel powers so stereo signals cannot vanish through phase cancellation.
    hop = round(rate * 0.02)
    window = np.hanning(hop * 2).astype('float32')
    hz = np.fft.rfftfreq(len(window), 1 / rate)
    power = 0
    for channel in block.T:
        frames = np.lib.stride_tricks.sliding_window_view(channel, len(window))[::hop]
        power += np.abs(np.fft.rfft(frames * window)) ** 2
    power[:, (hz < 30) | (hz > 10000)] = 0
    bass = hz < 180
    total = max(float(power.sum()), 1e-30)
    bass_ratio = float(power[:, bass].sum()) / total
    duration = len(block) / rate
    events = attacks(np.sqrt(power))
    low_events = attacks(np.sqrt(power[:, bass])) if bass_ratio >= 0.001 else []
    # Repetition of the attack envelope at 0.30–1.00 s lags, independent of BPM tags.
    pulse = 0.0
    if np.count_nonzero(events) >= 4 and len(events) > 50:
        smooth = np.convolve(events, [0.5, 1, 0.5])
        corr = np.correlate(smooth, smooth, 'full')[len(smooth) - 1:]
        pulse = float(corr[15:51].max() / corr[0])
    return {
        'bass_pct': round(bass_ratio * 100, 1),
        'high_pct': round(float(power[:, hz >= 4000].sum()) * 100 / total, 1),
        'attacks_s': round(np.count_nonzero(events) / duration, 2),
        'bass_attacks_s': round(np.count_nonzero(low_events) / duration, 2),
        'pulse': round(pulse, 2),
    }


def examples(sections, duration):
    # Favor substantive music for the first two, then seek contrast inside the song.
    usable = [s for s in sections if s['relative_db'] > -30 and duration - s['start_s'] >= 6]
    body = [s for s in usable if s['relative_db'] >= -6] or usable
    if not body:
        return {}
    median = np.median([s['attacks_s'] for s in body])
    busy = max(body, key=lambda s: s['attacks_s']) if len(body) > 1 else None
    typical = min((s for s in body if s != busy),
                  key=lambda s: (abs(s['attacks_s'] - median),
                                 abs(s['start_s'] + SECTION / 2 - duration / 2)))
    result = {'typical': typical['start_s']}
    if busy:
        result['busy'] = busy['start_s']
    left = [s for s in usable if s['start_s'] not in result.values()]
    if left:
        inner = [s for s in left if 0 < s['start_s'] < duration - SECTION]
        result['contrast'] = min(inner or left, key=lambda s: s['relative_db'])['start_s']
    return result


def local_file(location):
    if not isinstance(location, str) or not location or '://' in location:
        return None
    path = Path(location)
    if not path.is_absolute() or location.startswith(('//', '\\\\')) or path.drive.startswith('\\'):
        return None
    try:
        path = path.resolve(strict=True)
    except OSError:
        return None
    if str(path).startswith(('//', '\\\\')) or not path.is_file():
        return None
    return path


def analyze(track_id, location, clips=None):
    path = local_file(location)
    if not path:
        return {'status': 'unavailable'}
    sections, levels, peak = [], [], 0.0
    with sf.SoundFile(path) as source:
        rate = source.samplerate
        if not (8000 <= rate <= 192000 and 1 <= source.channels <= 2):
            return {'status': 'unsupported format'}
        duration = len(source) / rate
        if duration < 6:
            return {'status': 'too short'}
        for index, block in enumerate(source.blocks(blocksize=rate * SECTION, dtype='float32',
                                                    always_2d=True)):
            peak = max(peak, float(np.abs(block).max()))
            if not np.isfinite(block).all() or peak > 1e6:
                return {'status': 'invalid samples'}
            if len(block) < rate:
                continue
            levels.append(float(np.sqrt(np.mean(block ** 2, dtype='float64'))))
            sections.append({'start_s': index * SECTION, **describe(block, rate)})
        nonzero = [level for level in levels if level > 0]
        if not nonzero or peak < 1e-7:
            return {'status': 'silent'}
        reference = float(np.percentile(nonzero, 90))
        for section, level in zip(sections, levels):
            section['relative_db'] = round(float(20 * np.log10(max(1e-4, level / reference))), 1)
        picks = examples(sections, duration)
        if clips:
            # One track-wide gain keeps contrasts intact. Never boost into clipping.
            gain = min(10 ** (-18 / 20) / reference, 0.95 / peak)
            for kind, start in picks.items():
                source.seek(start * rate)
                chunk = source.read(rate * SECTION, dtype='float32')
                with (clips / f'{track_id}-{kind}.wav').open('xb') as output:
                    sf.write(output, chunk * gain, rate, format='WAV', subtype='PCM_16')
    return {'status': 'ok' if picks else 'insufficient active audio',
            'duration_s': round(duration, 3), 'examples': picks, 'sections': sections}


def extract(tracks, clips=None):
    locations = {}
    for track in tracks:
        track_id = track['id']
        if type(track_id) is not int or track_id <= 0:
            raise ValueError('Expected positive integer track IDs')
        location = track.get('location')
        if locations.setdefault(track_id, location) != location:
            locations[track_id] = False
    if clips:
        clips.mkdir()  # A fresh folder prevents overwriting previous excerpts.
    for track_id, location in locations.items():
        if location is False:
            yield {'id': track_id, 'status': 'conflicting locations'}
            continue
        try:
            evidence = analyze(track_id, location, clips)
        except (OSError, RuntimeError, ValueError):
            evidence = {'status': 'read or clip error'}
        yield {'id': track_id, **evidence}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inventory', type=Path)
    parser.add_argument('--clips', type=Path, help='New directory for example WAVs')
    args = parser.parse_args()
    data = json.loads(args.inventory.read_text(encoding='utf-8-sig'))
    records = data['tracks'] if isinstance(data, dict) else data
    print(json.dumps({'tracks': list(extract(records, args.clips))}, allow_nan=False))
