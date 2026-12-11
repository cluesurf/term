pub struct ProfileCardProps<'a> {
    pub title: &'a str,
    pub subtitle: &'a str,
    pub badge: &'a str,
}

pub fn render_profile_card(props: &ProfileCardProps<'_>) -> String {
    format!(
        "<article><span>{}</span><h2>{}</h2><p>{}</p></article>",
        props.badge, props.title, props.subtitle
    )
}
