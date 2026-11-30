"""Sequence models for knowledge tracing (PyTorch, CPU).

Two models, both predicting whether the NEXT answer is correct:

1. AgnosticGRU  (deployable idea): a GRU reads the student's whole answer sequence
   using only skill-agnostic signals (was it correct, was it a new skill, same skill
   as the previous answer). Its summary of the past is concatenated with the same 7
   features the logistic model uses, so it can only do better by learning something
   those features miss. No skill ids: it could be used in the LMS.

2. DKT  (reference only): the classic Deep Knowledge Tracing model. It embeds
   (skill id, correct) and predicts per skill. It needs ASSISTments skill ids, which
   the LMS does not have, so it is NOT deployable here. It is included to show what a
   skill-aware sequence model can reach on this dataset.

Leakage rule (tested): the prediction for step t may depend on answers 0..t-1 only.
The GRU therefore feeds step t the hidden state after step t-1; step 0 gets zeros.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
import torch
from features import FEATURES
from sklearn.metrics import roc_auc_score
from torch import nn

WINDOW = 100


class Windows:
    """A student's sequence cut into fixed-size windows, padded to WINDOW steps."""

    def __init__(self, df: pd.DataFrame, skill_index: dict[int, int], window: int = WINDOW):
        # df must come from features.build_features (sorted by user, order) and carry FEATURES
        feats, ys, skills, masks, users, rows = [], [], [], [], [], []
        for uid, g in df.groupby("user_id", sort=False):
            idx = g.index.to_numpy()
            for start in range(0, len(g), window):
                part = g.iloc[start : start + window]
                n = len(part)
                f = np.zeros((window, len(FEATURES)), dtype=np.float32)
                f[:n] = part[FEATURES].to_numpy(dtype=np.float32)
                y = np.zeros(window, dtype=np.float32)
                y[:n] = part["correct"].to_numpy(dtype=np.float32)
                s = np.zeros(window, dtype=np.int64)
                s[:n] = part["skill_id"].map(skill_index).to_numpy()
                m = np.zeros(window, dtype=bool)
                m[:n] = True
                r = np.full(window, -1, dtype=np.int64)
                r[:n] = idx[start : start + n]
                feats.append(f)
                ys.append(y)
                skills.append(s)
                masks.append(m)
                users.append(uid)
                rows.append(r)
        self.feats = torch.from_numpy(np.stack(feats))
        self.y = torch.from_numpy(np.stack(ys))
        self.skill = torch.from_numpy(np.stack(skills))
        self.mask = torch.from_numpy(np.stack(masks))
        self.users = np.array(users)
        self.rows = np.stack(rows)  # index into df, -1 for padding
        # skill-agnostic step input: correct, first time on this skill, same skill as previous
        first = (self.feats[:, :, FEATURES.index("has_history")] == 0).float()
        same_prev = torch.zeros_like(self.y)
        same_prev[:, 1:] = (self.skill[:, 1:] == self.skill[:, :-1]).float()
        self.step_in = torch.stack([self.y, first, same_prev], dim=2)

    def __len__(self) -> int:
        return len(self.y)

    def standardise(self, mean: torch.Tensor, scale: torch.Tensor) -> None:
        self.feats = (self.feats - mean) / scale


def shift_right(h: torch.Tensor) -> torch.Tensor:
    """State BEFORE step t = state after step t-1; zeros before step 0."""
    out = torch.zeros_like(h)
    out[:, 1:] = h[:, :-1]
    return out


class AgnosticGRU(nn.Module):
    def __init__(self, hidden: int = 32):
        super().__init__()
        self.gru = nn.GRU(3, hidden, batch_first=True)
        self.head = nn.Linear(hidden + len(FEATURES), 1)

    def forward(self, w: Windows, sel: torch.Tensor) -> torch.Tensor:
        h, _ = self.gru(w.step_in[sel])
        return self.head(torch.cat([shift_right(h), w.feats[sel]], dim=2)).squeeze(2)


class DKT(nn.Module):
    def __init__(self, n_skills: int, hidden: int = 64):
        super().__init__()
        self.embed = nn.Embedding(2 * n_skills, hidden)
        self.gru = nn.GRU(hidden, hidden, batch_first=True)
        self.out = nn.Linear(hidden, n_skills)
        self.n_skills = n_skills

    def forward(self, w: Windows, sel: torch.Tensor) -> torch.Tensor:
        skill = w.skill[sel]
        x = self.embed(skill * 2 + w.y[sel].long())
        h, _ = self.gru(x)
        logits = self.out(shift_right(h))
        return logits.gather(2, skill.unsqueeze(2)).squeeze(2)


def predict(model: nn.Module, w: Windows, batch: int = 256) -> np.ndarray:
    """Probabilities as a flat array aligned with w.rows (mask applied by the caller)."""
    model.eval()
    out = []
    with torch.no_grad():
        for i in range(0, len(w), batch):
            sel = torch.arange(i, min(i + batch, len(w)))
            out.append(torch.sigmoid(model(w, sel)))
    return torch.cat(out).numpy()


def masked_auc(model: nn.Module, w: Windows) -> float:
    p = predict(model, w)
    m = w.mask.numpy()
    return float(roc_auc_score(w.y.numpy()[m], p[m]))


def train_model(
    model: nn.Module,
    train: Windows,
    val: Windows,
    seed: int,
    epochs: int = 20,
    patience: int = 3,
    lr: float = 3e-3,
    batch: int = 64,
) -> tuple[nn.Module, int, float]:
    """Adam + early stopping on validation AUC. Returns (best model, best epoch, best val AUC)."""
    torch.manual_seed(seed)
    gen = torch.Generator().manual_seed(seed)
    opt = torch.optim.Adam(model.parameters(), lr=lr)
    loss_fn = nn.BCEWithLogitsLoss(reduction="none")
    best_auc, best_epoch, best_state = -1.0, 0, None
    for epoch in range(1, epochs + 1):
        model.train()
        order = torch.randperm(len(train), generator=gen)
        for i in range(0, len(train), batch):
            sel = order[i : i + batch]
            logits = model(train, sel)
            m = train.mask[sel]
            loss = (loss_fn(logits, train.y[sel]) * m).sum() / m.sum()
            opt.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
        auc = masked_auc(model, val)
        if auc > best_auc:
            best_auc, best_epoch = auc, epoch
            best_state = {k: v.clone() for k, v in model.state_dict().items()}
        elif epoch - best_epoch >= patience:
            break
    assert best_state is not None
    model.load_state_dict(best_state)
    return model, best_epoch, best_auc
