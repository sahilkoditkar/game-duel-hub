// Token bucket: `burst` immediate actions, refilled at `perSecond`.
class TokenBucket {
    constructor(burst, perSecond, now = Date.now) {
        this.burst = burst;
        this.perSecond = perSecond;
        this.now = now;
        this.tokens = burst;
        this.last = now();
    }

    take(cost = 1) {
        const t = this.now();
        this.tokens = Math.min(this.burst, this.tokens + ((t - this.last) / 1000) * this.perSecond);
        this.last = t;
        if (this.tokens < cost) return false;
        this.tokens -= cost;
        return true;
    }

    get full() {
        return this.tokens + ((this.now() - this.last) / 1000) * this.perSecond >= this.burst;
    }
}

// One bucket per key (IP address), forgetting keys once they have fully refilled.
class KeyedLimiter {
    constructor(burst, perSecond, maxKeys = 20000) {
        this.burst = burst;
        this.perSecond = perSecond;
        this.maxKeys = maxKeys;
        this.buckets = new Map();
    }

    take(key, cost = 1) {
        let bucket = this.buckets.get(key);
        if (!bucket) {
            if (this.buckets.size >= this.maxKeys) this.sweep();
            bucket = new TokenBucket(this.burst, this.perSecond);
            this.buckets.set(key, bucket);
        }
        return bucket.take(cost);
    }

    sweep() {
        for (const [key, bucket] of this.buckets) if (bucket.full) this.buckets.delete(key);
    }
}

module.exports = { TokenBucket, KeyedLimiter };
