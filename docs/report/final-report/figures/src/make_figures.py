"""Vẽ các biểu đồ của Phần 6 từ CSV trong figures/data. Chạy: python figures/src/make_figures.py"""
import csv
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
P = dict(blue="#0F4D92", blue2="#3775BA", green="#8BCF8B", red="#B64342", red2="#E9A6A1", grey="#CFCECE")
plt.rcParams.update({"font.family": ["DejaVu Sans"], "font.size": 15, "axes.linewidth": 2,
    "axes.spines.top": False, "axes.spines.right": False, "legend.frameon": False,
    "svg.fonttype": "none", "pdf.fonttype": 42})

def read(name):
    with open(ROOT / "data" / name, encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))

def save(fig, name):
    fig.tight_layout(pad=1)
    for ext in ("pdf", "png"):
        fig.savefig(ROOT / f"{name}.{ext}", dpi=300, bbox_inches="tight")
    plt.close(fig)

def comma(v, n=1):
    return f"{v:.{n}f}".replace(".", ",")

def benchmark():
    rows = read("benchmark_runs.csv")
    names = ["Ban đầu", "Thêm kiểm đáp án", "Giải trước, chọn đáp án sau"]
    vals = np.array([[100*int(r["generated"])/int(r["requested"]), 100*int(r["first_attempt_ok"])/int(r["generated"]),
                      100*int(r["key_match"])/int(r["key_total"])] for r in rows])
    fig, ax = plt.subplots(figsize=(11, 5.4)); x = np.arange(3); w = 0.26
    for i, (c, h) in enumerate(((P["red2"], "//"), (P["green"], ""), (P["blue"], ""))):
        pos = x + (i-1)*w
        ax.bar(pos, vals[i], w, color=c, hatch=h, edgecolor="black", linewidth=1.5, label=names[i])
        lo, hi = float(rows[i]["ci_low"]), float(rows[i]["ci_high"]); v = vals[i][2]
        ax.errorbar(pos[2], v, yerr=[[v-lo], [max(hi-v, 0)]], color="#272727", capsize=6, lw=2)
        for j in range(3):
            top = max(vals[i][j], hi) if j == 2 else vals[i][j]
            ax.text(pos[j], top+1.5, comma(vals[i][j]), ha="center", fontsize=13)
    ax.set_xticks(x, ["Sinh thành công", "Đạt ngay lần đầu", "Khớp đáp án"])
    ax.set_ylim(0, 112); ax.set_yticks(range(0, 101, 20)); ax.set_ylabel("Tỷ lệ (%)")
    ax.legend(ncol=3, loc="upper center", bbox_to_anchor=(0.5, -0.1), fontsize=13, columnspacing=1.2)
    save(fig, "fig_benchmark_runs")

def latency():
    rows = sorted(read("latency_per_seed.csv"), key=lambda r: float(r["total_s"]))
    b = np.array([float(r["blueprint_s"]) for r in rows]); g = np.array([float(r["generate_validate_s"]) for r in rows])
    t = np.array([float(r["total_s"]) for r in rows]); x = np.arange(len(rows))
    fig, ax = plt.subplots(figsize=(11, 5.2))
    ax.bar(x, b, color=P["blue"], edgecolor="black", linewidth=1.2, label="Trích Blueprint")
    ax.bar(x, g, bottom=b, color=P["green"], hatch="//", edgecolor="black", linewidth=1.2, label="Sinh 3 biến thể và kiểm chứng")
    for q, ls in ((50, "--"), (95, ":")):
        v = np.percentile(t, q); ax.axhline(v, color=P["red"], ls=ls, lw=2)
        ax.text(-0.6, v+0.25, f"p{q} = {comma(v)} s", color=P["red"], fontsize=13)
    ax.set_xticks(x, [r["seed"] for r in rows], rotation=60, fontsize=12); ax.set_xlim(-0.8, len(rows)-0.3)
    ax.set_ylabel("Thời gian (giây)"); ax.set_xlabel("Câu gốc, xếp theo tổng thời gian"); ax.set_ylim(0, 23.5)
    ax.legend(ncol=2, loc="upper center", bbox_to_anchor=(0.5, 1.13), fontsize=13)
    save(fig, "fig_latency_per_seed")
    print("latency: blueprint p50", np.median(b), "gen p50", np.median(g), "share", b.sum()/t.sum(), "p50/p95", np.percentile(t, [50, 95]), "max", t.max())

def concurrency():
    rows = sorted(read("concurrency_latency.csv"), key=lambda r: float(r["req_p95_before"])); y = np.arange(len(rows)); h = 0.38
    fig, axes = plt.subplots(1, 2, figsize=(13, 5.6), sharey=True)
    for ax, k, title in ((axes[0], "req", "Yêu cầu nghiệp vụ"), (axes[1], "health", "Kiểm tra sức khỏe khi có tải")):
        for s, off, c, hatch, lab in (("before", h/2, P["red2"], "//", "Trước tối ưu"), ("after", -h/2, P["blue"], "", "Sau tối ưu")):
            v = [float(r[f"{k}_p95_{s}"]) for r in rows]
            ax.barh(y+off, v, h, color=c, hatch=hatch, edgecolor="black", linewidth=1.2, label=lab)
            for yy, vv in zip(y+off, v): ax.text(vv+18, yy, comma(vv, 1 if vv < 10 else 0), va="center", fontsize=11.5)
        ax.set_title(title, fontsize=15); ax.set_xlabel("Độ trễ p95 (ms)"); ax.set_xlim(0, 1750)
    axes[0].set_yticks(y, [r["scenario"] for r in rows])
    hd, lb = axes[0].get_legend_handles_labels(); fig.legend(hd, lb, ncol=2, loc="lower center", bbox_to_anchor=(0.55, -0.06), fontsize=13)
    save(fig, "fig_concurrency")

def survey():
    D = np.array([[int(r[f"Q{i}"]) for i in range(1, 13)] for r in read("survey.csv")]); n = len(D); mean = D.mean(0)
    Q = ["Giao diện trực quan, dễ nhìn", "Bố cục rõ ràng, hợp lý", "Thao tác dễ hiểu, dễ làm", "Dễ tìm thông tin, chức năng", "Tải trang, phản hồi nhanh", "Hoạt động ổn định",
         "Chức năng đáp ứng nhu cầu", "Quy trình hợp lý, thuận tiện", "Kết quả đầu ra rõ ràng", "Nội dung dễ đọc, dễ hiểu", "Hài lòng tổng thể", "Sẵn sàng dùng tiếp"]
    C = {2: P["red2"], 3: P["grey"], 4: "#8FB7E0", 5: P["blue"]}; L = {2: "2 Không đồng ý", 3: "3 Trung lập", 4: "4 Đồng ý", 5: "5 Rất đồng ý"}
    order = np.argsort(mean, kind="stable"); fig, ax = plt.subplots(figsize=(12.5, 6.8))
    for i, j in enumerate(order):
        left = 0
        for k in (2, 3, 4, 5):
            c = int((D[:, j] == k).sum())
            if c:
                ax.barh(i, c, left=left, color=C[k], edgecolor="black", linewidth=1, height=0.72)
                ax.text(left+c/2, i, c, ha="center", va="center", fontsize=12, color="white" if k == 5 else "#272727")
            left += c
        ax.text(n+0.25, i, comma(mean[j], 2), va="center", fontsize=13, fontweight="bold")
    ax.text(n+0.25, 11.75, "TB", fontsize=13, fontweight="bold", va="center")
    ax.set_yticks(range(12), [f"{Q[j]} (C{j+1})" for j in order], fontsize=13); ax.set_xlim(0, n+1.2); ax.set_xticks(range(0, 14, 2)); ax.set_ylim(-0.6, 12.1)
    ax.set_xlabel(f"Số người trả lời (n = {n})")
    ax.legend([plt.Rectangle((0, 0), 1, 1, fc=C[k], ec="black") for k in C], list(L.values()), ncol=4, loc="upper center", bbox_to_anchor=(0.36, -0.11), fontsize=12.5)
    save(fig, "fig_survey"); assert D.min() >= 2
    print("survey mean", mean.round(2), "all", D.mean().round(3), ">=4", ((D >= 4).mean(0)*100).round(0), "Q11,12 >=4", (D[:, 10:] >= 4).sum(0), "all-5 rows", (D == 5).all(1).sum())

for f in (benchmark, latency, concurrency, survey):
    f()
