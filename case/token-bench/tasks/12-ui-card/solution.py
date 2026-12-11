def render_profile_card(title: str, subtitle: str, badge: str) -> str:
    return f"<article><span>{badge}</span><h2>{title}</h2><p>{subtitle}</p></article>"
