"""Student-level folds shared by the experiments (same assignment as compare_models.py)."""

from __future__ import annotations

import numpy as np
import pandas as pd


def make_folds(data: pd.DataFrame, n_folds: int, seed: int):
    """Yield (fold, fit_users, val_users, test_users); no student is in two sets.

    Reproduces compare_models.py exactly: shuffled students are dealt to folds in turn,
    and 10% of the training students form the validation set.
    """
    users = np.random.default_rng(seed).permutation(data["user_id"].unique())
    fold_of = {u: i % n_folds for i, u in enumerate(users)}
    for k in range(n_folds):
        test_users = users[[fold_of[u] == k for u in users]]
        train_users = users[[fold_of[u] != k for u in users]]
        rng = np.random.default_rng(seed + k)
        train_users = rng.permutation(train_users)
        n_val = max(1, int(0.1 * len(train_users)))
        yield k, train_users[n_val:], train_users[:n_val], test_users
