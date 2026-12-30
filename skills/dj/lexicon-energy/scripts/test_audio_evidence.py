"""Synthetic recordings only. Run with python -m unittest test_audio_evidence."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import numpy as np
import soundfile as sf

from audio_evidence import SECTION, describe, extract


RATE = 16000
TIMES = np.arange(SECTION * RATE) / RATE


def kicks(hz=2):
    return np.sin(2 * np.pi * 80 * TIMES) * np.exp(-22 * (TIMES % (1 / hz)))


class EvidenceTests(unittest.TestCase):
    def test_pulse_and_spectrum_are_gain_and_phase_independent(self):
        x = kicks()
        stereo = np.column_stack((x, -x))
        groove = describe(stereo, RATE)
        self.assertEqual(groove, describe(stereo * 0.125, RATE))
        self.assertGreater(groove['bass_pct'], 97)
        self.assertAlmostEqual(groove['bass_attacks_s'], 2, delta=0.1)
        self.assertGreater(groove['pulse'], 0.9)
        pad = describe(np.sin(2 * np.pi * 5600 * TIMES)[:, None], RATE)
        self.assertGreater(pad['high_pct'], 99)
        self.assertEqual(pad['pulse'], 0)
        self.assertEqual(pad['attacks_s'], 0)

    def test_skip_unusable_files_and_conflicting_ids(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = str(Path(tmp) / 'silence.wav')
            sf.write(path, np.zeros(7 * RATE), RATE)
            rows = list(extract([{'id': 1, 'location': path}, {'id': 2},
                                 {'id': 3, 'location': 'https://example.org/song.wav'},
                                 {'id': 4, 'location': path}, {'id': 4, 'location': 'another'},
                                 {'id': 5, 'location': path + '.missing'}]))
            self.assertEqual([r['id'] for r in rows], [1, 2, 3, 4, 5])
            self.assertEqual(rows[0]['status'], 'silent')
            self.assertEqual(rows[3]['status'], 'conflicting locations')
            self.assertTrue(all(r['status'] != 'ok' for r in rows))
            with self.assertRaises(ValueError):
                list(extract([{'id': True}]))

    def test_blind_cli_examples_use_common_gain_and_exclusive_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp).resolve()
            source = directory / 'audio.wav'
            sf.write(source, np.concatenate([kicks(), kicks() * 0.2, kicks(4)]), RATE)
            record = {'id': 23, 'location': str(source), 'energy': 9, 'title': 'secret'}
            inventory = directory / 'tracks.json'
            inventory.write_text(json.dumps({'tracks': [record, record]}), encoding='utf-8-sig')
            clips = directory / 'samples'
            output = subprocess.check_output([sys.executable, '-B', Path(__file__).with_name(
                'audio_evidence.py'), inventory, '--clips', clips])
            row, = json.loads(output)['tracks']
            self.assertEqual(row['status'], 'ok')
            self.assertFalse({'energy', 'title', 'location'} & row.keys())
            self.assertEqual(row['examples'], {'typical': 0, 'busy': SECTION * 2, 'contrast': SECTION})
            change = row['sections'][1]['relative_db'] - row['sections'][0]['relative_db']
            self.assertAlmostEqual(change, -14, delta=0.1)
            main, rate = sf.read(clips / '23-typical.wav')
            quiet, _ = sf.read(clips / '23-contrast.wav')
            self.assertEqual(len(main), rate * SECTION)
            self.assertAlmostEqual(np.max(quiet) / np.max(main), 0.2, places=3)
            with self.assertRaises(FileExistsError):
                list(extract([record], clips))


if __name__ == '__main__':
    unittest.main()
