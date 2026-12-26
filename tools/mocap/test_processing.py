import unittest
import numpy as np
from unittest.mock import MagicMock, patch
from fetch import RemoteFile
from processing import (
    clean_samples,
    resample,
    quaternion_resample,
    contact_states,
    smooth_positions,
)
from extract import fk


class ProcessingTests(unittest.TestCase):
    def test_range_rejection_does_not_read_archive_body(self):
        first, bad = MagicMock(), MagicMock()
        first.status_code = 206
        first.headers = {"Content-Range": "bytes 0-0/100000"}
        bad.status_code = 200
        bad.headers = {}
        with patch("fetch.requests.Session") as factory:
            factory.return_value.get.side_effect = [first, bad]
            with RemoteFile("https://example.invalid/archive.zip") as remote:
                with self.assertRaises(RuntimeError):
                    remote.read(10)
            bad.iter_content.assert_not_called()

    def test_range_seek_and_cache(self):
        first, body = MagicMock(), MagicMock()
        first.status_code = body.status_code = 206
        first.headers = {"Content-Range": "bytes 0-0/100000"}
        body.headers = {"Content-Range": "bytes 0-99999/100000"}
        body.iter_content.return_value = iter([b"x" * 100000])
        with patch("fetch.requests.Session") as factory:
            factory.return_value.get.side_effect = [first, body]
            with RemoteFile("https://example.invalid/archive.zip") as remote:
                self.assertEqual(remote.read(10), b"x" * 10)
                remote.seek(5)
                self.assertEqual(remote.read(10), b"x" * 10)
                self.assertEqual(remote.tell(), 15)
                self.assertEqual(factory.return_value.get.call_count, 2)

    def test_missing_and_duplicate_samples(self):
        t, p = clean_samples(
            [0, 0.02, 0.02, 0.03, 0.04], np.array([[0], [1], [3], [np.nan], [2]])
        )
        np.testing.assert_array_equal(t, [0, 0.02, 0.04])
        np.testing.assert_allclose(
            resample(t, p, np.array([0.01, 0.03])), [[0.5], [1.5]]
        )

    def test_long_gap_rejected(self):
        with self.assertRaises(ValueError):
            clean_samples([0, 0.01, 1], np.zeros((3, 3)))

    def test_no_extrapolation(self):
        with self.assertRaises(ValueError):
            resample(np.array([0, 1, 2]), np.zeros((3, 3)), [-1, 1])

    def test_quaternion_antipodes(self):
        q = np.array([[[0, 0, 0, 1]], [[0, 0, 0, -1]]], float)
        out = quaternion_resample([0, 1], q, [0, 0.5, 1])
        np.testing.assert_allclose(abs(out[:, :, 3]), 1)

    def test_force_hysteresis_unknown_is_not_support(self):
        f = np.array([[0, 50], [46, 30], [30, 24], [24, np.nan], [50, 10]])
        np.testing.assert_array_equal(
            contact_states(f), [[0, 1], [1, 1], [1, 0], [0, -1], [1, 0]]
        )

    def test_filter_preserves_constant_and_motion_timing(self):
        x = np.zeros((192, 3))
        x[96, 0] = 1
        y = smooth_positions(x)
        self.assertEqual(np.argmax(y[:, 0]), 96)
        np.testing.assert_allclose(smooth_positions(np.ones((192, 3))), 1, atol=1e-10)

    def test_hierarchy_shoulders_branch_from_spine2(self):
        p = np.zeros((1, 21, 3))
        p[:, 9, 1] = 1
        p[:, 10, 1] = 0.2
        p[:, 13, 0] = -0.2
        q = np.tile([0, 0, 0, 1], (1, 21, 1))
        out = fk(p, q)
        np.testing.assert_allclose(out[0, 13], [-0.2, 1, 0])


if __name__ == "__main__":
    unittest.main()
