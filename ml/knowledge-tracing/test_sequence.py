"""Tests for the sequence models. Skipped when PyTorch is not installed (CI installs only
requirements.txt; run `pip install -r requirements-dl.txt` to enable them)."""

import numpy as np
import pytest
from features import FEATURES, build_features
from synthetic import simulate

torch = pytest.importorskip("torch")

from sequence_models import DKT, AgnosticGRU, Windows, predict  # noqa: E402


def make(n_students=12, window=20):
    df = build_features(simulate(n_students=n_students, n_skills=5, steps=45, seed=3))
    skill_index = {int(s): i for i, s in enumerate(sorted(df["skill_id"].unique()))}
    return df, skill_index, Windows(df, skill_index, window)


def test_windows_cover_every_row_once_and_never_mix_students():
    df, _, w = make()
    rows = w.rows[w.mask.numpy()]
    assert sorted(rows.tolist()) == list(range(len(df)))
    for i in range(len(w)):
        idx = w.rows[i][w.mask[i].numpy()]
        assert df.loc[idx, "user_id"].nunique() == 1
        assert w.users[i] == df.loc[idx[0], "user_id"]


@pytest.mark.parametrize("kind", ["gru", "dkt"])
def test_prediction_at_step_t_never_uses_the_answer_at_t_or_later(kind):
    """Flip one answer and recompute features: predictions at or before it must not move."""
    df, skill_index, w = make()
    torch.manual_seed(0)
    model = AgnosticGRU(8) if kind == "gru" else DKT(len(skill_index), 8)
    base = predict(model, w)

    # change the label at position k of student 0's first window, rebuild everything
    k = 7
    first_rows = w.rows[0]
    flipped = df.copy()
    row = first_rows[k]
    flipped.loc[row, "correct"] = 1 - flipped.loc[row, "correct"]
    w2 = Windows(build_features(flipped.drop(columns=FEATURES)), skill_index, 20)
    assert (w2.rows == w.rows).all()  # same ordering, so predictions line up
    after = predict(model, w2)

    np.testing.assert_allclose(base[0, : k + 1], after[0, : k + 1], atol=1e-6)
    assert not np.allclose(base[0, k + 1 :], after[0, k + 1 :])  # but later steps may move


def test_models_output_valid_probabilities():
    _, skill_index, w = make()
    for model in (AgnosticGRU(8), DKT(len(skill_index), 8)):
        p = predict(model, w)
        assert p.shape == tuple(w.y.shape)
        assert ((p >= 0) & (p <= 1)).all()
