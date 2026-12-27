// 立体星星：用多层同形状面片沿 Z 轴堆叠出厚度，再整体绕 Y 轴自转
// 为了让「厚度」在等轴测视角下真的看得出来，加了棱边阴影、正面高光面与高光条
const LAYERS = 28

const starStyle = (index, depth) => {
  const ratio = index / (LAYERS - 1)
  const z = -depth + ratio * depth * 2
  // 靠后的层压暗，靠前的层提亮，模拟侧面受光
  const lightness = 54 + ratio * 28
  const hue = 35 - ratio * 7
  return {
    transform: `translateZ(${z.toFixed(2)}px)`,
    background: `linear-gradient(150deg, hsl(${hue} 96% ${Math.min(
      lightness + 9,
      93
    )}%) 0%, hsl(${hue - 6} 93% ${lightness}%) 52%, hsl(${hue - 11} 87% ${Math.max(
      lightness - 18,
      28
    )}%) 100%)`
  }
}

export default function Star3D({ size = 240, className = '' }) {
  // 星星越大，厚度按比例加；小尺寸也留足厚度，避免看起来是贴纸
  const depth = Math.max(14, Math.round(size * 0.2))

  return (
    <div
      className={`star3d-stage ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span className="star3d-halo" />
      <span className="star3d-ground" />
      <div className="star3d-float">
        <div className="star3d">
          {Array.from({ length: LAYERS }).map((_, index) => (
            <span key={index} className="star3d-layer" style={starStyle(index, depth)} />
          ))}
          {/* 棱边：稍微外扩一圈的暗面，让轮廓有厚度 */}
          <span
            className="star3d-layer star3d-edge"
            style={{ transform: `translateZ(${depth * 0.55}px) scale(1.012)` }}
          />
          {/* 正反两面加高光，让星面有金属质感 */}
          <span
            className="star3d-layer star3d-cap"
            style={{ transform: `translateZ(${depth + 0.8}px)` }}
          />
          <span
            className="star3d-layer star3d-bevel"
            style={{ transform: `translateZ(${depth + 1.4}px) scale(0.84)` }}
          />
          <span
            className="star3d-layer star3d-bevel star3d-bevel-2"
            style={{ transform: `translateZ(${depth + 2}px) scale(0.62)` }}
          />
          <span
            className="star3d-glint"
            style={{ transform: `translateZ(${depth + 2.6}px) rotate(-26deg)` }}
          />
          <span
            className="star3d-layer star3d-cap star3d-cap-back"
            style={{ transform: `translateZ(${-depth - 0.8}px)` }}
          />
        </div>
      </div>
      <span className="star3d-spark star3d-spark-a" />
      <span className="star3d-spark star3d-spark-b" />
      <span className="star3d-spark star3d-spark-c" />
    </div>
  )
}
