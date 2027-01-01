"""Draw the figures of Chapter 9 from data/*.csv. Run: python docs/evaluation/make_figures.py"""
import csv
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parent
OUT = ROOT.parent / "report" / "final-report" / "figures"
P = dict(blue="#0F4D92", blue2="#3775BA", green="#8BCF8B", red="#B64342", red2="#E9A6A1", grey="#CFCECE")
plt.rcParams.update({"font.family": ["DejaVu Sans"], "font.size": 15, "axes.linewidth": 2,
    "axes.spines.top": False, "axes.spines.right": False, "legend.frameon": False,
    "svg.fonttype": "none", "pdf.fonttype": 42})

def read(name):
    with open(ROOT / "data" / name, encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))

def save(fig, name):
    fig.tight_layout(pad=1)
    fig.savefig(OUT / f"{name}.png", dpi=300, bbox_inches="tight")
    plt.close(fig)

def num(v, n=1):
    return f"{v:.{n}f}"

def wilson(k, n, z=1.96):
    p, d = k/n, 1+z*z/n; c = p+z*z/2/n; h = z*(p*(1-p)/n+z*z/4/n/n)**0.5
    return 100*(c-h)/d, 100*(c+h)/d

def benchmark():
    rows = read("benchmark_runs.csv")
    names = ["Initial", "Answer-key check", "Solve first, then choose key"]
    fig, ax = plt.subplots(figsize=(11, 5.4)); x = np.arange(2); w = 0.26
    for i, (c, h) in enumerate(((P["red2"], "//"), (P["green"], ""), (P["blue"], ""))):
        r = {k: int(v) for k, v in rows[i].items() if k in ("requested", "generated", "first_attempt_ok")}
        for j, (k, n) in enumerate(((r["generated"], r["requested"]), (r["first_attempt_ok"], r["generated"]))):
            v = 100*k/n; lo, hi = wilson(k, n); pos = x[j]+(i-1)*w
            ax.bar(pos, v, w, color=c, hatch=h, edgecolor="black", linewidth=1.5, label=names[i] if j == 0 else None)
            ax.errorbar(pos, v, yerr=[[v-lo], [max(hi-v, 0)]], color="#272727", capsize=6, lw=2)
            ax.text(pos, max(v, hi)+1.5, num(v), ha="center", fontsize=13)
    ax.set_xticks(x, ["Generated", "Passed first time"])
    ax.set_ylim(0, 112); ax.set_yticks(range(0, 101, 20)); ax.set_ylabel("Rate (%)")
    ax.legend(ncol=3, loc="upper center", bbox_to_anchor=(0.5, -0.1), fontsize=13, columnspacing=1.2)
    save(fig, "eval_benchmark_runs")

def latency():
    rows = sorted(read("latency_per_seed.csv"), key=lambda r: float(r["total_s"]))
    b = np.array([float(r["blueprint_s"]) for r in rows]); g = np.array([float(r["generate_validate_s"]) for r in rows])
    t = np.array([float(r["total_s"]) for r in rows]); x = np.arange(len(rows))
    fig, ax = plt.subplots(figsize=(11, 5.2))
    ax.bar(x, b, color=P["blue"], edgecolor="black", linewidth=1.2, label="Blueprint extraction")
    ax.bar(x, g, bottom=b, color=P["green"], hatch="//", edgecolor="black", linewidth=1.2, label="Generate and validate 3 variants")
    for q, ls in ((50, "--"), (95, ":")):
        v = np.percentile(t, q); ax.axhline(v, color=P["red"], ls=ls, lw=2)
        ax.text(-0.6, v+0.25, f"p{q} = {num(v)} s", color=P["red"], fontsize=13)
    ax.set_xticks(x, [r["seed"] for r in rows], rotation=60, fontsize=12); ax.set_xlim(-0.8, len(rows)-0.3)
    ax.set_ylabel("Time (s)"); ax.set_xlabel("Source question, sorted by total time"); ax.set_ylim(0, 23.5)
    ax.legend(ncol=2, loc="upper center", bbox_to_anchor=(0.5, 1.13), fontsize=13)
    save(fig, "eval_latency_per_seed")
    print("latency: blueprint p50", np.median(b), "gen p50", np.median(g), "share", b.sum()/t.sum(), "p50/p95", np.percentile(t, [50, 95]), "max", t.max())

def concurrency():
    rows = sorted(read("concurrency_latency.csv"), key=lambda r: float(r["req_p95_before"])); y = np.arange(len(rows)); h = 0.38
    fig, axes = plt.subplots(1, 2, figsize=(13, 5.6), sharey=True)
    for ax, k, title in ((axes[0], "req", "Business requests"), (axes[1], "health", "Health check under load")):
        for s, off, c, hatch, lab in (("before", h/2, P["red2"], "//", "Before"), ("after", -h/2, P["blue"], "", "After")):
            v = [float(r[f"{k}_p95_{s}"]) for r in rows]
            ax.barh(y+off, v, h, color=c, hatch=hatch, edgecolor="black", linewidth=1.2, label=lab)
            for yy, vv in zip(y+off, v): ax.text(vv+18, yy, num(vv, 1 if vv < 10 else 0), va="center", fontsize=11.5)
        ax.set_title(title, fontsize=15); ax.set_xlabel("p95 latency (ms)"); ax.set_xlim(0, 1750)
    axes[0].set_yticks(y, [r["scenario"] for r in rows])
    hd, lb = axes[0].get_legend_handles_labels(); fig.legend(hd, lb, ncol=2, loc="lower center", bbox_to_anchor=(0.55, -0.06), fontsize=13)
    save(fig, "eval_concurrency")

SCORES = {2: P["red2"], 3: P["grey"], 4: "#8FB7E0", 5: P["blue"]}

def survey():
    """Ratings (1-5) by group. A blank cell means the respondent chose "cannot judge"; it is left out of the mean."""
    rows = read("survey.csv"); n = len(rows)
    groups = [("Website", {"Q6a": "Interface is easy on the eye", "Q6b": "Functions are where I expect them", "Q6c": "Steps are easy to carry out", "Q6d": "Labels and messages are clear", "Q6e": "Pages and generation are fast"}),
              ("Generated exam", {"Q8a": "Mathematically correct", "Q8b": "Keeps the question type and method", "Q8c": "Same difficulty as the source", "Q8d": "Well presented"}),
              ("Overall", {"Q9": "Saves time over writing by hand", "Q10": "Fits my teaching or revision needs", "Q12": "Overall satisfaction", "Q13": "Want to keep using it"})]
    fig, ax = plt.subplots(figsize=(13, 8.2)); y, ticks, names = 0, [], []
    for title, items in groups:
        ax.text(-0.3, y, title, ha="right", va="center", fontsize=14, fontweight="bold", color=P["blue"]); y -= 0.85
        V = {q: np.array([int(r[q]) for r in rows if r[q]]) for q in items}
        for q in sorted(items, key=lambda q: -V[q].mean()):
            v, left = V[q], 0
            for k in (5, 4, 3, 2):
                c = int((v == k).sum())
                if c:
                    ax.barh(y, c, left=left, color=SCORES[k], edgecolor="black", linewidth=1, height=0.74)
                    ax.text(left+c/2, y, c, ha="center", va="center", fontsize=12, color="white" if k == 5 else "#272727")
                left += c
            if left < n:
                ax.barh(y, n-left, left=left, color="white", edgecolor="#767676", linewidth=1, height=0.74, hatch="///")
                ax.text(left+(n-left)/2, y, n-left, ha="center", va="center", fontsize=12, bbox=dict(fc="white", ec="none", pad=1.2))
            ax.text(n+0.4, y, num(v.mean(), 2), va="center", fontsize=13, fontweight="bold")
            ticks.append(y); names.append(items[q]); print(q, len(v), num(v.mean(), 2), int((v >= 4).sum())); y -= 1
            assert v.min() >= 2
        y -= 0.25
    ax.text(n+0.4, 0, "Mean", fontsize=13, fontweight="bold", va="center")
    ax.set_yticks(ticks, names, fontsize=13); ax.set_xlim(0, n+2.2); ax.set_xticks(range(0, n+1, 5)); ax.set_ylim(y+0.6, 0.6)
    ax.set_xlabel(f"Respondents (n = {n})")
    ax.legend([plt.Rectangle((0, 0), 1, 1, fc=SCORES[k], ec="black") for k in (5, 4, 3, 2)] + [plt.Rectangle((0, 0), 1, 1, fc="white", ec="#767676", hatch="///")],
              ["5 (best)", "4", "3", "2", "Cannot judge"], ncol=5, loc="upper center", bbox_to_anchor=(0.42, -0.1), fontsize=13, columnspacing=1.4)
    save(fig, "eval_survey")

def survey_use():
    """Completion, difficult steps and barriers. The last two allowed several answers."""
    rows = read("survey.csv"); n = len(rows)
    panels = [("(a) Made a complete exam", "completed", {"alone": "Yes, alone", "with help": "Yes, with help", "partly": "Only in part"}, P["blue"]),
              ("(b) Steps with difficulty", "difficulty", {"review": "Reviewing questions", "wait": "Waiting for generation", "configure": "Configuring the exam", "export": "Exporting files", "upload": "Uploading the source", "none": "No difficulty"}, P["blue2"]),
              ("(c) Barriers to real use", "barriers", {"accuracy": "Doubts about accuracy", "missing topics": "Missing topics", "privacy": "Exam data privacy", "account": "Needs account, Internet", "editing": "Too much editing", "slow": "Too slow", "format": "Export format", "none": "No barrier"}, P["red"])]
    fig, axes = plt.subplots(1, 3, figsize=(17, 5.4))
    for ax, (title, col, names, color) in zip(axes, panels):
        got = [a for r in rows for a in r[col].split(";")]; assert set(got) <= set(names)
        keys = [k for k in names if k != "none"]
        if col != "completed":
            keys.sort(key=lambda k: -got.count(k)); keys.append("none")
        for i, k in enumerate(keys):
            c = got.count(k); ax.barh(-i, c, color=P["grey"] if k == "none" else color, edgecolor="black", linewidth=1, height=0.7)
            ax.text(c+0.35, -i, c, va="center", fontsize=14, fontweight="bold"); print(col, k, c)
        ax.set_yticks([-i for i in range(len(keys))], [names[k] for k in keys], fontsize=13); ax.set_ylim(-7.6, 0.6)
        ax.set_xlim(0, 20); ax.set_xticks(range(0, 21, 5)); ax.set_title(title, fontsize=15, fontweight="bold", loc="left"); ax.set_xlabel(f"Respondents (n = {n})", fontsize=14)
        if len(keys) < 8: ax.set_ylim(-len(keys)+0.4, 0.6)
    save(fig, "eval_survey_use")

for f in (benchmark, latency, concurrency, survey, survey_use):
    f()
