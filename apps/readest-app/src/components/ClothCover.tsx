import './ClothCover.css';

const editions = [
  ['#123d32', '#98b784', '#edab85'],
  ['#78372a', '#dd9760', '#fed191'],
  ['#483954', '#ca98aa', '#edd5bb'],
  ['#163955', '#6aa7aa', '#f6c77b'],
  ['#353f23', '#a4ad65', '#edb758'],
  ['#612840', '#d78392', '#ffcd93'],
] as const;
function Plate({ variant }: { variant: number }) {
  const [, leaf, accent] = editions[variant]!;
  const gold = '#efd4a0';
  return (
    <svg viewBox='0 0 100 86' aria-hidden='true' fill='none' stroke={gold} strokeWidth='1'>
      {variant === 0 ? (
        <>
          <path d='M29 78V35a21 21 0 0 1 42 0v43M33 78V36a17 17 0 0 1 34 0v42M50 19v59M32 44h36M32 68h36' />
          {[0, 1].map((i) => (
            <g key={i} transform={i ? 'translate(100 0) scale(-1 1)' : ''}>
              <path d='M12 80Q32 65 18 47T38 8M19 56Q5 46 8 32M23 31Q21 14 11 10' stroke={leaf} />
              {[12, 24, 37, 51, 64, 75].map((y, j) => (
                <g key={y} transform={`translate(${j === 0 ? 29 : 18} ${y})`}>
                  <path
                    d='M0 0Q-13 0 -14 -10Q-4 -10 0 0M0 0Q4 -10 12 -9Q10 0 0 0'
                    fill={leaf}
                    stroke='none'
                  />
                  {j % 2 === i && (
                    <g fill={accent} stroke='none'>
                      {[0, 72, 144, 216, 288].map((r) => (
                        <ellipse key={r} cy='-3' rx='2.5' ry='3.4' transform={`rotate(${r})`} />
                      ))}
                    </g>
                  )}
                </g>
              ))}
            </g>
          ))}
          <circle cx='55' cy='52' r='2' fill={gold} />
        </>
      ) : variant === 1 ? (
        <>
          {[34, 30, 23, 11].map((r) => (
            <circle key={r} cx='50' cy='43' r={r} />
          ))}
          {Array.from({ length: 24 }, (_, i) => (
            <path key={i} d='M50 14v4' transform={`rotate(${i * 15} 50 43)`} />
          ))}
          <path d='M50 21v22l16 9M8 66L92 20' strokeWidth='2' />
          <ellipse cx='50' cy='43' rx='48' ry='14' transform='rotate(-29 50 43)' stroke={leaf} />
          <circle cx='83' cy='25' r='4' fill={accent} />
        </>
      ) : variant === 2 ? (
        <>
          <path d='M9 71Q53 69 78 9M16 80Q31 66 31 17M58 79Q49 62 88 45' strokeWidth='1.6' />
          {[
            [30, 26],
            [64, 34],
            [78, 52],
            [43, 63],
            [19, 48],
          ].map(([x, y], i) => (
            <g key={i} transform={`translate(${x} ${y}) rotate(${i * 23})`}>
              {[0, 60, 120, 180, 240, 300].map((r) => (
                <ellipse
                  key={r}
                  cy='-7'
                  rx='4'
                  ry='8'
                  fill={i % 2 ? leaf : accent}
                  strokeWidth='.5'
                  transform={`rotate(${r})`}
                />
              ))}
              <circle r='3' fill='#94506d' />
            </g>
          ))}
        </>
      ) : variant === 3 ? (
        <>
          <circle cx='65' cy='29' r='16' fill={accent} />
          <path d='M16 53h68L73 64H29zM42 14L14 49H42ZM47 11L68 49H47Z' fill={gold} />
          {[0, 6, 12, 18].map((y) => (
            <path
              key={y}
              d='M1 60q8 -7 16 0t16 0t16 0t16 0t16 0t17 0'
              transform={`translate(0 ${y})`}
              stroke={leaf}
              strokeWidth='2'
            />
          ))}
        </>
      ) : variant === 4 ? (
        <>
          <circle cx='50' cy='38' r='27' fill={accent} />
          {[0, 1].map((i) => (
            <g key={i} transform={i ? 'translate(100 0) scale(-1 1)' : ''}>
              <path d='M40 85Q31 34 7 10' />
              {[0, 1, 2, 3, 4, 5].map((j) => (
                <path
                  key={j}
                  d='M0 0Q-15 2 -24 -10Q-4 -13 0 0Q-3 -14 7 -25Q13 -9 0 0'
                  transform={`translate(${16 + j * 5} ${26 + j * 11})`}
                  fill={leaf}
                  strokeWidth='.6'
                />
              ))}
            </g>
          ))}
        </>
      ) : (
        <>
          <path d='M18 69h64L89 24L65 47L50 13L35 47L11 24Z' strokeWidth='2' />
          <path d='M19 62h62M20 74h60' />
          {[11, 50, 89].map((x) => (
            <circle key={x} cx={x} cy={x === 50 ? 12 : 23} r='4' fill={accent} />
          ))}
          <path fill={leaf} d='M50 34l8 13 -8 10 -8 -10Z' />
        </>
      )}
    </svg>
  );
}
export default function ClothCover({
  title,
  author,
  seed,
}: {
  title: string;
  author: string;
  seed: string;
}) {
  const variant = Array.from(seed).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 6, 0);
  return (
    <span className='cloth-cover' style={{ backgroundColor: editions[variant]![0] }}>
      <strong dir='auto'>{title}</strong>
      <Plate variant={variant} />
      <span dir='auto'>{author}</span>
    </span>
  );
}
