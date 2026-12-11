export interface ProfileCardProps {
  title: string
  subtitle: string
  badge: string
}

export function renderProfileCard(props: ProfileCardProps): string {
  return `<article><span>${props.badge}</span><h2>${props.title}</h2><p>${props.subtitle}</p></article>`
}
