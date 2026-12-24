import {
    createProgram,
    createFullscreenQuad,
    createFBO,
    resizeFBO,
    uniformLoc,
} from '../webgl/glUtils.js';
import {
    FULLSCREEN_VERT,
    BLOOM_THRESHOLD_FRAG,
    BLOOM_BLUR_FRAG,
    BLOOM_COMPOSITE_FRAG,
    CHROMA_VIGNETTE_FRAG,
    GRADE_GRAIN_FRAG,
    BLIT_FRAG,
} from '../webgl/shaders.js';
/** @import { PostFxUniforms } from './PostFxUniforms.js' */

/** @typedef {ReturnType<typeof createFBO>} RenderTarget */

/**
 * Off-screen targets, all created together on the first resize.
 * @typedef {Object} RenderTargets
 * @property {RenderTarget} ping Full resolution; holds the frame after the bloom and grade passes.
 * @property {RenderTarget} pong Full resolution; holds the frame after the chroma pass.
 * @property {RenderTarget} bloomA Half resolution.
 * @property {RenderTarget} bloomB Half resolution.
 */

const BLOOM_THRESHOLD = 0.55;
const KAWASE_PASSES = 4;

/**
 * WebGL2 post-processing backend: threshold bloom, chroma/vignette, grade/grain.
 */
export class WebGL2PostFxBackend {
    /**
     * @param {WebGL2RenderingContext} gl
     */
    constructor(gl) {
        this.gl = gl;
        this._quad = createFullscreenQuad(gl);

        this._thresholdProg = createProgram(gl, FULLSCREEN_VERT, BLOOM_THRESHOLD_FRAG);
        this._blurProg = createProgram(gl, FULLSCREEN_VERT, BLOOM_BLUR_FRAG);
        this._compositeProg = createProgram(gl, FULLSCREEN_VERT, BLOOM_COMPOSITE_FRAG);
        this._chromaProg = createProgram(gl, FULLSCREEN_VERT, CHROMA_VIGNETTE_FRAG);
        this._gradeProg = createProgram(gl, FULLSCREEN_VERT, GRADE_GRAIN_FRAG);
        this._blitProg = createProgram(gl, FULLSCREEN_VERT, BLIT_FRAG);

        this._sceneTex = gl.createTexture();
        this._width = 0;
        this._height = 0;
        /** @type {RenderTargets | null} */
        this._targets = null;
    }

    /**
     * @param {number} width
     * @param {number} height
     * @returns {RenderTargets}
     */
    resize(width, height) {
        const gl = this.gl;
        let targets = this._targets;
        if (targets && width === this._width && height === this._height) return targets;
        this._width = width;
        this._height = height;

        const halfW = Math.max(1, Math.floor(width / 2));
        const halfH = Math.max(1, Math.floor(height / 2));

        if (!targets) {
            targets = {
                ping: createFBO(gl, width, height),
                pong: createFBO(gl, width, height),
                bloomA: createFBO(gl, halfW, halfH),
                bloomB: createFBO(gl, halfW, halfH),
            };
            this._targets = targets;
        } else {
            resizeFBO(gl, targets.ping, width, height);
            resizeFBO(gl, targets.pong, width, height);
            resizeFBO(gl, targets.bloomA, halfW, halfH);
            resizeFBO(gl, targets.bloomB, halfW, halfH);
        }

        gl.bindTexture(gl.TEXTURE_2D, this._sceneTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindTexture(gl.TEXTURE_2D, null);
        return targets;
    }

    /**
     * @param {PostFxUniforms} uniforms
     * @param {HTMLCanvasElement} sceneCanvas
     */
    render(uniforms, sceneCanvas) {
        const gl = this.gl;
        const [width, height] = uniforms.resolution;
        const targets = this.resize(width, height);

        gl.viewport(0, 0, width, height);
        gl.bindTexture(gl.TEXTURE_2D, this._sceneTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sceneCanvas);

        this._runBloomPass(targets, width, height, uniforms.bloomStrength);
        this._runChromaPass(targets, uniforms);
        this._runGradePass(targets, uniforms);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, width, height);
        // No clear: the quad covers every pixel, and clearing a desynchronized canvas can flicker.
        gl.bindVertexArray(this._quad.vao);
        gl.useProgram(this._blitProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, targets.ping.texture);
        gl.uniform1i(uniformLoc(gl, this._blitProg, 'uTex'), 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.bindVertexArray(null);
    }

    /**
     * @param {RenderTargets} targets
     * @param {number} width
     * @param {number} height
     * @param {number} bloomStrength
     */
    _runBloomPass(targets, width, height, bloomStrength) {
        const gl = this.gl;
        const halfW = Math.max(1, Math.floor(width / 2));
        const halfH = Math.max(1, Math.floor(height / 2));

        gl.bindFramebuffer(gl.FRAMEBUFFER, targets.bloomA.fbo);
        gl.viewport(0, 0, halfW, halfH);
        gl.useProgram(this._thresholdProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this._sceneTex);
        gl.uniform1i(uniformLoc(gl, this._thresholdProg, 'uScene'), 0);
        gl.uniform1f(uniformLoc(gl, this._thresholdProg, 'uThreshold'), BLOOM_THRESHOLD);
        gl.bindVertexArray(this._quad.vao);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        let read = targets.bloomA;
        let write = targets.bloomB;
        gl.useProgram(this._blurProg);
        const blurTex = uniformLoc(gl, this._blurProg, 'uTex');
        const blurTexel = uniformLoc(gl, this._blurProg, 'uTexelSize');
        const blurOffset = uniformLoc(gl, this._blurProg, 'uOffset');

        for (let i = 0; i < KAWASE_PASSES; i++) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, write.fbo);
            gl.viewport(0, 0, halfW, halfH);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, read.texture);
            gl.uniform1i(blurTex, 0);
            gl.uniform2f(blurTexel, 1 / halfW, 1 / halfH);
            gl.uniform2f(blurOffset, 1.0 + i, 1.0 + i);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            const tmp = read;
            read = write;
            write = tmp;
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, targets.ping.fbo);
        gl.viewport(0, 0, width, height);
        gl.useProgram(this._compositeProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this._sceneTex);
        gl.uniform1i(uniformLoc(gl, this._compositeProg, 'uScene'), 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, read.texture);
        gl.uniform1i(uniformLoc(gl, this._compositeProg, 'uBloom'), 1);
        gl.uniform1f(uniformLoc(gl, this._compositeProg, 'uBloomStrength'), bloomStrength * 0.55);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    /**
     * @param {RenderTargets} targets
     * @param {PostFxUniforms} uniforms
     */
    _runChromaPass(targets, uniforms) {
        const gl = this.gl;
        const [width, height] = uniforms.resolution;

        gl.bindFramebuffer(gl.FRAMEBUFFER, targets.pong.fbo);
        gl.viewport(0, 0, width, height);
        gl.useProgram(this._chromaProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, targets.ping.texture);
        gl.uniform1i(uniformLoc(gl, this._chromaProg, 'uTex'), 0);
        gl.uniform2f(uniformLoc(gl, this._chromaProg, 'uResolution'), width, height);
        gl.uniform1f(uniformLoc(gl, this._chromaProg, 'uChromaOffset'), uniforms.chromaOffset);
        gl.uniform1f(uniformLoc(gl, this._chromaProg, 'uCriticalIntensity'), uniforms.criticalIntensity);
        gl.uniform1f(uniformLoc(gl, this._chromaProg, 'uTime'), uniforms.time);
        gl.bindVertexArray(this._quad.vao);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    /**
     * @param {RenderTargets} targets
     * @param {PostFxUniforms} uniforms
     */
    _runGradePass(targets, uniforms) {
        const gl = this.gl;
        const [width, height] = uniforms.resolution;
        const flash = uniforms.impactFlashColor || { r: 255, g: 255, b: 255 };

        gl.bindFramebuffer(gl.FRAMEBUFFER, targets.ping.fbo);
        gl.viewport(0, 0, width, height);
        gl.useProgram(this._gradeProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, targets.pong.texture);
        gl.uniform1i(uniformLoc(gl, this._gradeProg, 'uTex'), 0);
        gl.uniform2f(uniformLoc(gl, this._gradeProg, 'uResolution'), width, height);
        gl.uniform1f(uniformLoc(gl, this._gradeProg, 'uTime'), uniforms.time);
        gl.uniform1f(uniformLoc(gl, this._gradeProg, 'uCriticalIntensity'), uniforms.criticalIntensity);
        gl.uniform1f(uniformLoc(gl, this._gradeProg, 'uComboT'), uniforms.comboT);
        gl.uniform1f(uniformLoc(gl, this._gradeProg, 'uComboPulse'), uniforms.comboPulse);
        gl.uniform1f(uniformLoc(gl, this._gradeProg, 'uGrainAmount'), uniforms.grainAmount);
        gl.uniform1f(uniformLoc(gl, this._gradeProg, 'uGrainHighQuality'), uniforms.grainHighQuality ? 1 : 0);
        gl.uniform1f(uniformLoc(gl, this._gradeProg, 'uBloomSynergy'), uniforms.bloomSynergy);
        gl.uniform3f(
            uniformLoc(gl, this._gradeProg, 'uImpactFlashColor'),
            flash.r / 255, flash.g / 255, flash.b / 255
        );
        gl.bindVertexArray(this._quad.vao);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    dispose() {
        const gl = this.gl;
        gl.deleteTexture(this._sceneTex);
        const targets = this._targets;
        if (targets) {
            for (const target of [targets.ping, targets.pong, targets.bloomA, targets.bloomB]) {
                gl.deleteFramebuffer(target.fbo);
                gl.deleteTexture(target.texture);
            }
        }
        gl.deleteBuffer(this._quad.buffer);
        gl.deleteVertexArray(this._quad.vao);
    }
}
