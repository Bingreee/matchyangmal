/**
 * 하루하루의 규칙. 날마다 '마감(남은 수)'이 있고, 2일차부터 새 규칙이 하나씩 더해집니다.
 */
export interface DayRule {
  /** 이 안에 상자 8개를 보내야 합니다 */
  moves: number;
  /** 하루 시작 때 바닥에 떨어져 있는 반품 개수 */
  junkAtStart: number;
  /** 몇 수마다 반품이 하나씩 떨어지는지 (0이면 없음) */
  junkEvery: number;
  /** 큰 물건이 더 자주 나옴 */
  bigItems: boolean;
  title: string;
  desc: string;
}

export function dayRule(day: number): DayRule {
  switch (day) {
    case 1:
      return { moves: 24, junkAtStart: 0, junkEvery: 0, bigItems: false, title: '첫 출근', desc: '24수 안에 상자 8개를 보내세요' };
    case 2:
      return { moves: 20, junkAtStart: 4, junkEvery: 0, bigItems: false, title: '반품 입고', desc: '회색 반품도 상자에 함께 담아 보내야 해요' };
    case 3:
      return { moves: 18, junkAtStart: 3, junkEvery: 0, bigItems: true, title: '큰 물건 입고', desc: '큰 물건이 자주 들어와요' };
    case 4:
      return { moves: 17, junkAtStart: 3, junkEvery: 7, bigItems: true, title: '반품 폭주', desc: '7수마다 반품이 하나씩 떨어져요' };
    default: {
      const k = day - 4;
      const every = Math.max(4, 7 - k);
      const moves = Math.max(14, 17 - k);
      return { moves, junkAtStart: 4, junkEvery: every, bigItems: true, title: '연말 특수', desc: `${moves}수 마감, ${every}수마다 반품` };
    }
  }
}
