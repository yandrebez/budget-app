export const newId = (): string => crypto.randomUUID()

let lastSeq = 0
/** Ever-increasing number stamped on a transaction when it is logged, so lists can keep the order things were entered in. */
export const nextSeq = (): number => (lastSeq = Math.max(Date.now(), lastSeq + 1))
