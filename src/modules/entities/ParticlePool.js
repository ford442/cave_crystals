// @ts-check

/**
 * Free-list pool with O(1) swap-remove release.
 * @template {{ _poolIndex?: number }} T Pooled object.
 * @template {unknown[]} A Arguments `acquire` forwards to `resetFn`.
 */
export class ParticlePool {
    /**
     * @param {() => T} createFn
     * @param {(obj: T, ...args: A) => void} resetFn
     * @param {number} [initialSize]
     */
    constructor(createFn, resetFn, initialSize = 50) {
        this.createFn = createFn;
        this.resetFn = resetFn;
        /** @type {T[]} */
        this.available = [];
        /** @type {T[]} */
        this.inUse = [];
        for (let i = 0; i < initialSize; i++) {
            this.available.push(createFn());
        }
    }

    /**
     * @param {A} args
     * @returns {T}
     */
    acquire(...args) {
        const obj = this.available.pop() || this.createFn();
        this.resetFn(obj, ...args);
        obj._poolIndex = this.inUse.length;
        this.inUse.push(obj);
        return obj;
    }

    /** @param {T} obj */
    release(obj) {
        const idx = obj._poolIndex;
        if (idx !== undefined && idx >= 0 && idx < this.inUse.length) {
            const last = this.inUse.pop();
            if (last && last !== obj) {
                last._poolIndex = idx;
                this.inUse[idx] = last;
            }
            obj._poolIndex = -1;
            this.available.push(obj);
        }
    }

    releaseAll() {
        for (let i = 0; i < this.inUse.length; i++) {
            this.inUse[i]._poolIndex = -1;
            this.available.push(this.inUse[i]);
        }
        this.inUse.length = 0;
    }
}
