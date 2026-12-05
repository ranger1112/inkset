import type { ThemeInput } from "./theme-schema";

export const seedThemes: ThemeInput[] = [
  {
    schemaVersion: 1,
    slug: "paper-minimal",
    name: "纸感极简",
    description: "米白背景、深灰正文，适合长文阅读。",
    platform: "wechat",
    category: "minimal",
    tags: ["极简","长文","浅色"],
    license: "MIT",
    version: "1.0.0",
    price: 0,
    currency: "CNY",
    tokens: {
      "page": {
        "background": "#faf9f7",
        "color": "#333333",
        "fontFamily": "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
        "fontSize": "16px",
        "lineHeight": "1.9",
        "padding": "28px 20px"
      },
      "headings": {
        "h1": {
          "fontSize": "26px",
          "fontWeight": "700",
          "color": "#1f1f1f",
          "lineHeight": "1.45",
          "margin": "0 0 24px",
          "letterSpacing": "0.5px"
        },
        "h2": {
          "fontSize": "22px",
          "fontWeight": "700",
          "color": "#1f1f1f",
          "lineHeight": "1.5",
          "margin": "36px 0 16px",
          "paddingLeft": "12px",
          "borderLeft": "3px solid #2f6f68"
        },
        "h3": {
          "fontSize": "18px",
          "fontWeight": "700",
          "color": "#1f1f1f",
          "lineHeight": "1.6",
          "margin": "28px 0 12px"
        },
        "h4": {
          "fontSize": "16px",
          "fontWeight": "700",
          "color": "#1f1f1f",
          "lineHeight": "1.6",
          "margin": "24px 0 10px"
        },
        "h5": {
          "fontSize": "15px",
          "fontWeight": "700",
          "color": "#1f1f1f",
          "lineHeight": "1.6",
          "margin": "20px 0 8px"
        },
        "h6": {
          "fontSize": "14px",
          "fontWeight": "700",
          "color": "#666666",
          "lineHeight": "1.6",
          "margin": "18px 0 8px"
        }
      },
      "paragraph": {
        "margin": "0 0 18px",
        "fontSize": "16px",
        "lineHeight": "1.9",
        "color": "#333333"
      },
      "link": {
        "color": "#2f6f68",
        "textDecoration": "none",
        "borderBottom": "1px dashed #9fc4bf"
      },
      "linkUrl": {
        "fontSize": "12px",
        "color": "#999999",
        "wordBreak": "break-all"
      },
      "strong": {
        "fontWeight": "700",
        "color": "#1f1f1f"
      },
      "em": {
        "fontStyle": "italic"
      },
      "del": {
        "color": "#999999"
      },
      "inlineCode": {
        "background": "#f2f0ec",
        "color": "#b4552d",
        "fontSize": "14px",
        "padding": "2px 6px",
        "borderRadius": "3px",
        "fontFamily": "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace"
      },
      "codeBlock": {
        "background": "#f2f0ec",
        "color": "#333333",
        "fontSize": "13px",
        "lineHeight": "1.7",
        "padding": "14px 16px",
        "borderRadius": "6px",
        "fontFamily": "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace"
      },
      "codeLang": {
        "fontSize": "11px",
        "color": "#8a8378",
        "marginBottom": "6px",
        "letterSpacing": "0.5px"
      },
      "blockquote": {
        "background": "#f5f2ed",
        "color": "#6b645c",
        "borderLeft": "3px solid #d8d2c8",
        "padding": "12px 16px",
        "margin": "20px 0",
        "borderRadius": "0 4px 4px 0"
      },
      "list": {
        "paddingLeft": "24px",
        "margin": "0 0 18px"
      },
      "listItem": {
        "margin": "8px 0",
        "lineHeight": "1.8"
      },
      "table": {
        "borderColor": "#e5e0d8",
        "headerBackground": "#f2f0ec",
        "cellPadding": "8px 10px",
        "fontSize": "14px",
        "color": "#333333"
      },
      "hr": {
        "borderTop": "1px solid #e5e0d8",
        "margin": "28px 0"
      },
      "image": {
        "maxWidth": "100%",
        "borderRadius": "4px",
        "display": "block",
        "margin": "16px auto"
      },
      "checkbox": {
        "color": "#2f6f68",
        "fontWeight": "700"
      }
    },
  },
  {
    schemaVersion: 1,
    slug: "tech-blue",
    name: "技术蓝",
    description: "纯白背景、蓝色强调，适合技术文档。",
    platform: "wechat",
    category: "tech",
    tags: ["技术","蓝色","文档"],
    license: "MIT",
    version: "1.0.0",
    price: 0,
    currency: "CNY",
    tokens: {
      "page": {
        "background": "#ffffff",
        "color": "#24292f",
        "fontFamily": "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
        "fontSize": "16px",
        "lineHeight": "1.85",
        "padding": "28px 20px"
      },
      "headings": {
        "h1": {
          "fontSize": "27px",
          "fontWeight": "700",
          "color": "#0f172a",
          "lineHeight": "1.4",
          "margin": "0 0 24px"
        },
        "h2": {
          "fontSize": "22px",
          "fontWeight": "700",
          "color": "#0f172a",
          "lineHeight": "1.5",
          "margin": "36px 0 16px",
          "paddingBottom": "8px",
          "borderBottom": "1px solid #d0d7de"
        },
        "h3": {
          "fontSize": "18px",
          "fontWeight": "700",
          "color": "#0f172a",
          "lineHeight": "1.6",
          "margin": "28px 0 12px"
        },
        "h4": {
          "fontSize": "16px",
          "fontWeight": "700",
          "color": "#0f172a",
          "lineHeight": "1.6",
          "margin": "24px 0 10px"
        },
        "h5": {
          "fontSize": "15px",
          "fontWeight": "700",
          "color": "#0f172a",
          "lineHeight": "1.6",
          "margin": "20px 0 8px"
        },
        "h6": {
          "fontSize": "14px",
          "fontWeight": "700",
          "color": "#57606a",
          "lineHeight": "1.6",
          "margin": "18px 0 8px"
        }
      },
      "paragraph": {
        "margin": "0 0 18px",
        "fontSize": "16px",
        "lineHeight": "1.85",
        "color": "#24292f"
      },
      "link": {
        "color": "#0969da",
        "textDecoration": "none",
        "borderBottom": "1px solid #a8c7fa"
      },
      "linkUrl": {
        "fontSize": "12px",
        "color": "#8c959f",
        "wordBreak": "break-all"
      },
      "strong": {
        "fontWeight": "700",
        "color": "#0f172a"
      },
      "em": {
        "fontStyle": "italic"
      },
      "del": {
        "color": "#8c959f"
      },
      "inlineCode": {
        "background": "#eff1f3",
        "color": "#cf222e",
        "fontSize": "14px",
        "padding": "2px 6px",
        "borderRadius": "3px",
        "fontFamily": "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace"
      },
      "codeBlock": {
        "background": "#0d1117",
        "color": "#e6edf3",
        "fontSize": "13px",
        "lineHeight": "1.7",
        "padding": "16px 18px",
        "borderRadius": "8px",
        "fontFamily": "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace"
      },
      "codeLang": {
        "fontSize": "11px",
        "color": "#8b949e",
        "marginBottom": "8px",
        "letterSpacing": "0.5px"
      },
      "blockquote": {
        "background": "#f6f8fa",
        "color": "#57606a",
        "borderLeft": "3px solid #d0d7de",
        "padding": "12px 16px",
        "margin": "20px 0",
        "borderRadius": "0 6px 6px 0"
      },
      "list": {
        "paddingLeft": "24px",
        "margin": "0 0 18px"
      },
      "listItem": {
        "margin": "8px 0",
        "lineHeight": "1.8"
      },
      "table": {
        "borderColor": "#d0d7de",
        "headerBackground": "#f6f8fa",
        "cellPadding": "8px 10px",
        "fontSize": "14px",
        "color": "#24292f"
      },
      "hr": {
        "borderTop": "1px solid #d0d7de",
        "margin": "28px 0"
      },
      "image": {
        "maxWidth": "100%",
        "borderRadius": "6px",
        "display": "block",
        "margin": "16px auto"
      },
      "checkbox": {
        "color": "#0969da",
        "fontWeight": "700"
      }
    },
  },
  {
    schemaVersion: 1,
    slug: "magazine-warm",
    name: "杂志暖橙",
    description: "暖白背景、橙色强调，适合品牌与生活方式内容。",
    platform: "wechat",
    category: "magazine",
    tags: ["杂志","暖色","品牌"],
    license: "MIT",
    version: "1.0.0",
    price: 0,
    currency: "CNY",
    tokens: {
      "page": {
        "background": "#fffaf5",
        "color": "#3d3a36",
        "fontFamily": "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
        "fontSize": "16px",
        "lineHeight": "2",
        "padding": "32px 22px"
      },
      "headings": {
        "h1": {
          "fontSize": "30px",
          "fontWeight": "700",
          "color": "#2b2620",
          "lineHeight": "1.35",
          "margin": "0 0 28px",
          "letterSpacing": "1px"
        },
        "h2": {
          "fontSize": "24px",
          "fontWeight": "700",
          "color": "#2b2620",
          "lineHeight": "1.45",
          "margin": "40px 0 18px",
          "paddingBottom": "10px",
          "borderBottom": "2px solid #f3d9c6"
        },
        "h3": {
          "fontSize": "19px",
          "fontWeight": "700",
          "color": "#2b2620",
          "lineHeight": "1.6",
          "margin": "30px 0 12px"
        },
        "h4": {
          "fontSize": "17px",
          "fontWeight": "700",
          "color": "#2b2620",
          "lineHeight": "1.6",
          "margin": "26px 0 10px"
        },
        "h5": {
          "fontSize": "16px",
          "fontWeight": "700",
          "color": "#2b2620",
          "lineHeight": "1.6",
          "margin": "22px 0 8px"
        },
        "h6": {
          "fontSize": "14px",
          "fontWeight": "700",
          "color": "#8a7a6a",
          "lineHeight": "1.6",
          "margin": "20px 0 8px"
        }
      },
      "paragraph": {
        "margin": "0 0 20px",
        "fontSize": "16px",
        "lineHeight": "2",
        "color": "#3d3a36"
      },
      "link": {
        "color": "#d96c2f",
        "textDecoration": "none",
        "borderBottom": "1px dashed #f0b98f"
      },
      "linkUrl": {
        "fontSize": "12px",
        "color": "#a08f7d",
        "wordBreak": "break-all"
      },
      "strong": {
        "fontWeight": "700",
        "color": "#2b2620"
      },
      "em": {
        "fontStyle": "italic"
      },
      "del": {
        "color": "#a08f7d"
      },
      "inlineCode": {
        "background": "#fdf1e7",
        "color": "#c25a1f",
        "fontSize": "14px",
        "padding": "2px 6px",
        "borderRadius": "4px",
        "fontFamily": "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace"
      },
      "codeBlock": {
        "background": "#fdf1e7",
        "color": "#4a3a2c",
        "fontSize": "13px",
        "lineHeight": "1.75",
        "padding": "16px 18px",
        "borderRadius": "8px",
        "fontFamily": "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace"
      },
      "codeLang": {
        "fontSize": "11px",
        "color": "#a08f7d",
        "marginBottom": "8px",
        "letterSpacing": "1px"
      },
      "blockquote": {
        "background": "#fdf1e7",
        "color": "#7a6553",
        "borderLeft": "3px solid #e07a3f",
        "padding": "14px 18px",
        "margin": "22px 0",
        "borderRadius": "0 6px 6px 0"
      },
      "list": {
        "paddingLeft": "24px",
        "margin": "0 0 20px"
      },
      "listItem": {
        "margin": "9px 0",
        "lineHeight": "1.9"
      },
      "table": {
        "borderColor": "#f0dccb",
        "headerBackground": "#fdf1e7",
        "cellPadding": "9px 11px",
        "fontSize": "14px",
        "color": "#3d3a36"
      },
      "hr": {
        "borderTop": "1px solid #f0dccb",
        "margin": "30px 0"
      },
      "image": {
        "maxWidth": "100%",
        "borderRadius": "6px",
        "display": "block",
        "margin": "18px auto"
      },
      "checkbox": {
        "color": "#d96c2f",
        "fontWeight": "700"
      }
    },
  },
];
