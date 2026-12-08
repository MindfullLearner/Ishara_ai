"""Branded transactional emails for ISHARA AI.

Look C palette from frontend/src/styles/tokens.css: cream paper, deep forest
(ginkgo) green primary, a restrained vermilion accent, plum ink text.
Email-safe: table layout, inline styles, web-safe font stacks (Georgia for the
editorial headings, Arial/Helvetica for body), a "bulletproof" table button,
and a plain-text part with the same content.
"""
import html

PAPER = "#f8f1e3"
PAPER_RAISED = "#fffaf0"
PAPER_DEEP = "#efe4cf"
FOREST = "#2f5d46"
FOREST_DEEP = "#1f4232"
FOREST_TINT = "#ecf2ed"
VERMILION = "#d93a2b"
VERMILION_INK = "#b02a1e"
INK = "#2a1f23"
INK_2 = "#54464a"
INK_3 = "#6e6064"

SERIF = "Georgia, 'Times New Roman', Times, serif"
SANS = "'DM Sans', 'Segoe UI', Arial, Helvetica, sans-serif"
CONDENSED = "'Oswald', 'Arial Narrow', Arial, Helvetica, sans-serif"


def build_email(
    *,
    name: str,
    eyebrow: str,
    heading: str,
    intro: str,
    button_label: str,
    link: str,
    expiry_note: str,
    steps: list[str] | None = None,
    security_note: str,
    preheader: str,
) -> tuple[str, str]:
    """Return (plain_text, html) for one transactional email."""
    display_name = (name or "").strip() or "there"
    e = html.escape
    safe_link = e(link, quote=True)

    text_lines = [
        f"Hello {display_name},",
        "",
        intro,
        "",
        f"{button_label}:",
        link,
        "",
        expiry_note,
    ]
    if steps:
        text_lines += ["", *[f"{i}. {step}" for i, step in enumerate(steps, 1)]]
    text_lines += ["", security_note, "", "ISHARA AI", "Pakistan Sign Language communication platform"]
    text_body = "\n".join(text_lines)

    steps_html = ""
    if steps:
        items = "".join(
            f"""<tr>
  <td valign="top" width="28" style="padding:0 0 10px;font-family:{SANS};font-size:13px;font-weight:700;color:{FOREST};">{i:02d}</td>
  <td valign="top" style="padding:0 0 10px;font-family:{SANS};font-size:14px;line-height:1.55;color:{INK_2};">{e(step)}</td>
</tr>"""
            for i, step in enumerate(steps, 1)
        )
        steps_html = f"""<tr><td style="padding:4px 0 18px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid {PAPER_DEEP};padding-top:16px;">
    <tr><td style="padding:16px 0 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">{items}</table>
    </td></tr>
  </table>
</td></tr>"""

    html_body = f"""<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>{e(heading)}</title>
<style>
  @media (max-width: 600px) {{
    .ish-card {{ padding: 28px 22px !important; }}
    .ish-h1 {{ font-size: 26px !important; }}
    .ish-btn a {{ display: block !important; }}
  }}
</style>
</head>
<body style="margin:0;padding:0;background:{PAPER};-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:{PAPER};">{e(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{PAPER};">
    <tr>
      <td align="center" style="padding:36px 14px 28px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
          <tr>
            <td style="padding:0 4px 18px;">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="font-family:{CONDENSED};font-size:20px;font-weight:700;letter-spacing:0.14em;color:{FOREST_DEEP};text-transform:uppercase;">ISHARA<span style="color:{VERMILION};">&nbsp;&middot;&nbsp;</span>AI</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="ish-card" style="background:{PAPER_RAISED};border:1px solid {PAPER_DEEP};border-radius:18px;padding:40px 40px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr><td style="padding:0 0 14px;">
                  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
                    <td width="22" valign="middle"><div style="height:2px;line-height:2px;font-size:0;background:{VERMILION};">&nbsp;</div></td>
                    <td style="padding-left:10px;font-family:{SANS};font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:{VERMILION_INK};">{e(eyebrow)}</td>
                  </tr></table>
                </td></tr>
                <tr><td class="ish-h1" style="padding:0 0 16px;font-family:{SERIF};font-size:30px;line-height:1.2;font-weight:normal;color:{FOREST_DEEP};">{e(heading)}</td></tr>
                <tr><td style="padding:0 0 6px;font-family:{SANS};font-size:15px;line-height:1.6;color:{INK};">Hello {e(display_name)},</td></tr>
                <tr><td style="padding:0 0 26px;font-family:{SANS};font-size:15px;line-height:1.65;color:{INK_2};">{e(intro)}</td></tr>
                <tr><td style="padding:0 0 26px;">
                  <table role="presentation" cellpadding="0" cellspacing="0" class="ish-btn">
                    <tr><td align="center" bgcolor="{FOREST}" style="border-radius:999px;background:{FOREST};">
                      <a href="{safe_link}" target="_blank" style="display:inline-block;padding:14px 30px;font-family:{SANS};font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px;">{e(button_label)}&nbsp;&rarr;</a>
                    </td></tr>
                  </table>
                </td></tr>
                <tr><td style="padding:0 0 22px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{FOREST_TINT};border-radius:12px;">
                    <tr><td style="padding:14px 16px;font-family:{SANS};font-size:13px;line-height:1.55;color:{INK_2};">
                      <strong style="color:{FOREST_DEEP};">{e(expiry_note)}</strong><br>
                      Button not working? Copy and paste this link into your browser:<br>
                      <a href="{safe_link}" target="_blank" style="color:{FOREST};word-break:break-all;">{safe_link}</a>
                    </td></tr>
                  </table>
                </td></tr>
                {steps_html}
                <tr><td style="padding:0;font-family:{SANS};font-size:13px;line-height:1.6;color:{INK_3};">{e(security_note)}</td></tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:22px 12px 0;font-family:{SANS};font-size:12px;line-height:1.6;color:{INK_3};">
              <span style="font-family:{SERIF};font-style:italic;color:{FOREST};">Learn it your way.</span> Understand through sign.<br>
              ISHARA AI &middot; Pakistan Sign Language communication platform<br>
              This is an automated message about your account. Please don&rsquo;t reply.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
"""
    return text_body, html_body
