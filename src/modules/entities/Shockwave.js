// @ts-check

export class Shockwave {
    /**
     * @param {number} x
     * @param {number} y
     * @param {string} color
     */
    constructor(x, y, color) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.radius = 10;
        this.maxRadius = 150;
        this.life = 1.0;
        this.width = 10;
    }

    update(timeScale = 1.0) {
        this.radius += 10 * timeScale; // Expand fast
        this.life -= 0.05 * timeScale; // Fade out
        this.width = Math.max(0, this.width - 0.5 * timeScale);
    }
}
