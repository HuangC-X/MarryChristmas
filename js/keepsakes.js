const CONFIG = {
  recipient: "小锦",
  voucherCode: "NO:2612245201314",
  voucherExternalCandidates: ["voucher.jpg", "voucher.png"],
  letter: {
    title: "见字如晤 · 致亲爱的小锦",
    paragraphs: [
      "亲爱的小锦：",
      "圣诞快乐！当你点亮这棵樱粉极光下的圣诞树时，2026 年的雪夜便正式只属于我们两个人了。",
      "这一年里，和你一起走过的每一个寻常日子，都在我心里慢慢积攒成最明亮的星光。谢谢你总是带着温柔与光亮出现在我身边，让忙碌的生活有了最值得奔赴的期待。",
      "今晚没有办法把整片极光和玫瑰园装进礼盒寄给你，所以我把它们写进了这片会下雪的星空里——绕着圣诞树不停奔跑的小火车，像我想一直陪你走过岁岁年年的心意；而那颗在星河里扑通跳动的爱心，每一次起伏都是我对你的偏爱。",
      "树下还藏着一张专属的金戒指兑换券，编码是 2612245201314，没有期限、随时生效。愿往后的每一个冬天，我们都能握紧彼此的手，把平淡的日子过成童话。"
    ],
    signature: "永远偏爱你的我\n2026 年 12 月 25 日 · 圣诞夜"
  }
};

// 渲染手写信内容
function initLetterContent() {
  document.getElementById("letter-title").textContent = CONFIG.letter.title;
  const body = document.getElementById("letter-body");
  body.innerHTML = "";
  CONFIG.letter.paragraphs.forEach((text) => {
    const p = document.createElement("p");
    p.textContent = text;
    body.appendChild(p);
  });
  document.getElementById("letter-sign").innerHTML = CONFIG.letter.signature.replace(/\n/g, "<br/>");
}

/*************************************************************************
 * 3. 高清无水印黑金水波纹金戒指兑换券（自动检测外部图片，否则 Canvas 实时绘制）
 *************************************************************************/
let usingExternalVoucher = false;
let externalVoucherSrc = "";

function drawProceduralVoucher() {
  const canvas = document.getElementById("voucher-canvas");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;

  // 1) 黑曜石深邃背景
  const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.45, 60, W * 0.5, H * 0.5, W * 0.72);
  bgGrad.addColorStop(0, "#1c1714");
  bgGrad.addColorStop(0.55, "#0d0b0e");
  bgGrad.addColorStop(1, "#050406");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2) 细腻流金水波纹底纹
  ctx.save();
  for (let i = 0; i < 28; i++) {
    ctx.beginPath();
    const baseY = (H / 26) * i;
    for (let x = 0; x <= W; x += 18) {
      const wave =
        Math.sin(x * 0.0065 + i * 0.55) * 24 +
        Math.cos(x * 0.014 - i * 0.35) * 11;
      const y = baseY + wave;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const alpha = 0.05 + (i % 5) * 0.018;
    ctx.strokeStyle = `rgba(235, 194, 108, ${alpha})`;
    ctx.lineWidth = i % 3 === 0 ? 1.8 : 0.9;
    ctx.stroke();
  }
  ctx.restore();

  // 3) 左侧水波纹金戒指光晕与徽章
  const cx = W * 0.24;
  const cy = H * 0.5;
  const halo = ctx.createRadialGradient(cx, cy, 12, cx, cy, 180);
  halo.addColorStop(0, "rgba(255, 224, 150, 0.32)");
  halo.addColorStop(0.5, "rgba(218, 165, 65, 0.1)");
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, 180, 0, Math.PI * 2);
  ctx.fill();

  // 涟漪同心环
  for (let r = 82; r <= 148; r += 22) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(245, 211, 128, ${0.26 - (r - 82) * 0.003})`;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // 绘制立体水波纹金戒指
  ctx.save();
  ctx.translate(cx, cy + 12);
  const ringGrad = ctx.createLinearGradient(-75, -75, 75, 75);
  ringGrad.addColorStop(0, "#fff2c2");
  ringGrad.addColorStop(0.35, "#e6b85c");
  ringGrad.addColorStop(0.7, "#b67e28");
  ringGrad.addColorStop(1, "#ffebb0");

  ctx.beginPath();
  ctx.ellipse(0, 0, 68, 62, -0.18, 0, Math.PI * 2);
  ctx.lineWidth = 15;
  ctx.strokeStyle = ringGrad;
  ctx.stroke();

  // 戒圈内高光
  ctx.beginPath();
  ctx.ellipse(0, 0, 61, 55, -0.18, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 248, 220, 0.72)";
  ctx.stroke();

  // 戒托与璀璨星芒主钻
  ctx.translate(0, -64);
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(18, -4);
  ctx.lineTo(0, 14);
  ctx.lineTo(-18, -4);
  ctx.closePath();
  const gemGrad = ctx.createLinearGradient(-16, -24, 16, 14);
  gemGrad.addColorStop(0, "#ffffff");
  gemGrad.addColorStop(0.45, "#ffe8f2");
  gemGrad.addColorStop(1, "#f5d380");
  ctx.fillStyle = gemGrad;
  ctx.fill();
  ctx.strokeStyle = "#fff8dc";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 十字星芒
  ctx.strokeStyle = "rgba(255, 248, 225, 0.9)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -40); ctx.lineTo(0, 26);
  ctx.moveTo(-34, -4); ctx.lineTo(34, -4);
  ctx.stroke();
  ctx.restore();

  // 4) 双层鎏金装饰边框与四角回纹
  const goldStroke = ctx.createLinearGradient(0, 0, W, H);
  goldStroke.addColorStop(0, "#f9e3a2");
  goldStroke.addColorStop(0.5, "#c59034");
  goldStroke.addColorStop(1, "#fae6ad");

  ctx.strokeStyle = goldStroke;
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(245, 211, 128, 0.45)";
  ctx.strokeRect(42, 42, W - 84, H - 84);

  // 竖向分隔虚线
  ctx.save();
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.moveTo(W * 0.43, 86);
  ctx.lineTo(W * 0.43, H - 86);
  ctx.strokeStyle = "rgba(245, 211, 128, 0.32)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  // 5) 瘦金体风格清劲排版（细骨高挑、锋芒利落）
  const textX = W * 0.48;
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(245, 211, 128, 0.78)";
  ctx.font = '300 22px "Noto Serif SC", "Songti SC", serif';
  ctx.fillText("2026 CHRISTMAS · EXCLUSIVE VOUCHER", textX, 148);

  // 主标题：使用横向微压缩 + 细笔画模拟瘦金体清瘦劲挺韵味
  ctx.save();
  ctx.translate(textX, 252);
  ctx.scale(0.86, 1.08);
  const titleGrad = ctx.createLinearGradient(0, -60, 480, 10);
  titleGrad.addColorStop(0, "#fff5d6");
  titleGrad.addColorStop(0.5, "#f3cb74");
  titleGrad.addColorStop(1, "#d9a242");
  ctx.fillStyle = titleGrad;
  ctx.font = '300 72px "Noto Serif SC", "STSong", "Songti SC", serif';
  ctx.fillText("金 戒 指 兑 换 券", 0, 0);
  ctx.restore();

  // 副标题与礼遇说明
  ctx.save();
  ctx.translate(textX, 336);
  ctx.scale(0.9, 1.05);
  ctx.fillStyle = "#fce7c2";
  ctx.font = '300 32px "Noto Serif SC", "STSong", serif';
  ctx.fillText(`致 ${CONFIG.recipient} · 专属圣诞礼遇`, 0, 0);
  ctx.restore();

  // 细金分割线
  const lineGrad = ctx.createLinearGradient(textX, 0, W - 90, 0);
  lineGrad.addColorStop(0, "rgba(245, 211, 128, 0.85)");
  lineGrad.addColorStop(1, "rgba(245, 211, 128, 0.05)");
  ctx.fillStyle = lineGrad;
  ctx.fillRect(textX, 376, 560, 1.5);

  ctx.fillStyle = "rgba(255, 240, 215, 0.84)";
  ctx.font = '300 24px "Noto Serif SC", serif';
  ctx.fillText("凭此券可随时兑换心仪金戒指一枚", textX, 438);
  ctx.fillText("不限款式 · 终身有效 · 见券即兑", textX, 484);

  // 专属编码铭牌
  ctx.fillStyle = "rgba(245, 211, 128, 0.1)";
  ctx.strokeStyle = "rgba(245, 211, 128, 0.55)";
  ctx.lineWidth = 1.4;
  ctx.fillRect(textX, 542, 495, 68);
  ctx.strokeRect(textX, 542, 495, 68);

  ctx.fillStyle = "#f9dfa0";
  ctx.font = '600 30px "Noto Serif SC", monospace';
  ctx.fillText(CONFIG.voucherCode, textX + 26, 587);

  // 底部落款
  ctx.fillStyle = "rgba(245, 211, 128, 0.56)";
  ctx.font = '300 18px "Noto Serif SC", serif';
  ctx.fillText("WINTER 2026 · LOVE IS FOREVER", textX, 668);

  // 散落细碎星尘
  for (let i = 0; i < 42; i++) {
    const sx = 60 + Math.random() * (W - 120);
    const sy = 60 + Math.random() * (H - 120);
    const sr = 0.8 + Math.random() * 1.8;
    ctx.fillStyle = `rgba(255, 236, 185, ${0.2 + Math.random() * 0.55})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
}

function initVoucherMedia() {
  drawProceduralVoucher();
  const imgEl = document.getElementById("voucher-img");
  const canvasEl = document.getElementById("voucher-canvas");

  // 按顺序探测同目录下是否存在用户自定义的 voucher.jpg / voucher.png
  let idx = 0;
  function tryNext() {
    if (idx >= CONFIG.voucherExternalCandidates.length) return;
    const candidate = CONFIG.voucherExternalCandidates[idx++];
    const probe = new Image();
    probe.onload = () => {
      usingExternalVoucher = true;
      externalVoucherSrc = candidate;
      imgEl.src = candidate;
      imgEl.style.display = "block";
      canvasEl.style.display = "none";
    };
    probe.onerror = tryNext;
    probe.src = candidate;
  }
  tryNext();
}
