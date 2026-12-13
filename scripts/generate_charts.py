import json
from pathlib import Path
import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "eval" / "results"
RESULTS.mkdir(parents=True, exist_ok=True)

# 1. Intent Classification Bar Chart
intent_data = json.loads((RESULTS / "intent_eval.json").read_text(encoding="utf-8"))
models = ["rule_baseline", "tfidf_centroid", "naive_bayes"]
labels = ["Rule Baseline", "TF-IDF Centroid", "Naive Bayes"]
acc = [intent_data["models"][m]["accuracy"] * 100 for m in models]
f1 = [intent_data["models"][m]["macroF1"] * 100 for m in models]

x = np.arange(len(labels))
width = 0.35

fig, ax = plt.subplots(figsize=(7.5, 4.5), dpi=160)
b1 = ax.bar(x - width/2, acc, width, label="Accuracy (%)", color="#2563eb")
b2 = ax.bar(x + width/2, f1, width, label="Macro-F1 (%)", color="#10b981")

ax.set_ylabel("Score (%)")
ax.set_title(f"Intent Classification on Held-Out Test Set (N={intent_data['testSize']})")
ax.set_xticks(x)
ax.set_xticklabels(labels)
ax.set_ylim(0, 112)
ax.grid(axis="y", linestyle="--", alpha=0.35)
ax.legend()

for bar in list(b1) + list(b2):
    h = bar.get_height()
    ax.annotate(f"{h:.1f}%", xy=(bar.get_x() + bar.get_width()/2, h),
                xytext=(0, 3), textcoords="offset points", ha="center", va="bottom", fontsize=9)

fig.tight_layout()
fig.savefig(RESULTS / "intent_accuracy_comparison.png")
plt.close(fig)

# 2. Confusion Matrix Heatmap (Naive Bayes)
classes = sorted(intent_data["models"]["naive_bayes"]["perClass"].keys())
cm_dict = intent_data["models"]["naive_bayes"]["confusion"]
matrix = np.array([[cm_dict.get(actual, {}).get(pred, 0) for pred in classes] for actual in classes])

fig, ax = plt.subplots(figsize=(10, 8.5), dpi=160)
im = ax.imshow(matrix, cmap="Blues", aspect="auto")
ax.set_xticks(np.arange(len(classes)))
ax.set_yticks(np.arange(len(classes)))
ax.set_xticklabels(classes, rotation=60, ha="right", fontsize=7.5)
ax.set_yticklabels(classes, fontsize=7.5)
ax.set_xlabel("Predicted Intent")
ax.set_ylabel("True Intent")
ax.set_title("Naive Bayes Intent Confusion Matrix (Held-Out Test Set)")
fig.colorbar(im, ax=ax, fraction=0.04, pad=0.03)

for i in range(len(classes)):
    for j in range(len(classes)):
        val = matrix[i, j]
        if val > 0:
            ax.text(j, i, str(val), ha="center", va="center",
                    color="white" if val > matrix.max() * 0.5 else "black", fontsize=7)

fig.tight_layout()
fig.savefig(RESULTS / "confusion_matrix.png")
plt.close(fig)

# 3. Element Matching Comparison Chart
match_data = json.loads((RESULTS / "matching_eval.json").read_text(encoding="utf-8"))
method_labels = {
    "exact_only": "Exact Only",
    "tfidf": "TF-IDF",
    "fuzzy": "Fuzzy + Phonetic",
    "hybrid": "Hybrid Lexical",
    "hybrid_embeddings": "Hybrid + MiniLM"
}
ordered = ["exact_only", "tfidf", "fuzzy", "hybrid", "hybrid_embeddings"]
by_m = {row["method"]: row for row in match_data["summary"]}

top1 = [by_m[m]["top1Accuracy"] * 100 for m in ordered]
top3 = [by_m[m]["top3Accuracy"] * 100 for m in ordered]
m_names = [method_labels[m] for m in ordered]

x2 = np.arange(len(m_names))
fig, ax = plt.subplots(figsize=(8.2, 4.6), dpi=160)
b1 = ax.bar(x2 - width/2, top1, width, label="Top-1 Accuracy (%)", color="#3b82f6")
b2 = ax.bar(x2 + width/2, top3, width, label="Top-3 Accuracy (%)", color="#8b5cf6")

ax.set_ylabel("Accuracy (%)")
ax.set_title(f"Element Matching Accuracy Across HTML Snapshots (N={match_data['total']})")
ax.set_xticks(x2)
ax.set_xticklabels(m_names, rotation=12, ha="right")
ax.set_ylim(0, 112)
ax.grid(axis="y", linestyle="--", alpha=0.35)
ax.legend()

for bar in list(b1) + list(b2):
    h = bar.get_height()
    ax.annotate(f"{h:.1f}%", xy=(bar.get_x() + bar.get_width()/2, h),
                xytext=(0, 3), textcoords="offset points", ha="center", va="bottom", fontsize=8.5)

fig.tight_layout()
fig.savefig(RESULTS / "matching_accuracy_comparison.png")
plt.close(fig)

print("Generated 3 PNG charts in eval/results/")
