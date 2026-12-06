import symbol from '../assets/vant/vant-symbol-app-icon.svg'
import wordmarkDark from '../assets/vant/vant-wordmark-white.svg'
import wordmarkLight from '../assets/vant/vant-wordmark-obsidian.svg'

export function BrandMark({ height = 24, className, style }) {
  return <img src={symbol} alt="" aria-hidden="true" width={height} height={height} className={className}
    style={{ flex: 'none', ...style }} />
}

export default function BrandLogo({ size = 34, as: Tag = 'span', className = '', style }) {
  return (
    <Tag className={('brand-lockup ' + className).trim()} dir="ltr" style={{ fontSize: size, ...style }}>
      <BrandMark height={size} />
      <img className="brand-wordmark-dark" src={wordmarkDark} alt="VANT" />
      <img className="brand-wordmark-light" src={wordmarkLight} alt="VANT" />
    </Tag>
  )
}
