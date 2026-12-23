/**
 * 조회가 끝나기 전에 또 부르면 겹쳐 실행하지 않고, 끝난 뒤 한 번만 더 실행한다.
 * 먼저 보낸 조회가 늦게 도착해 최신 내용을 덮어쓰는 일을 막는다.
 */
export function coalesce(run: () => unknown): () => Promise<void> {
  let busy = false;
  let again = false;
  return async () => {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    do {
      again = false;
      try {
        await run();
      } catch (error) {
        console.error("다시 조회하지 못했습니다", error);
      }
    } while (again);
    busy = false;
  };
}
