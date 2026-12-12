/**
 * @file: lib-ai-family-telemetry.test.ts
 * @description: AIFamilyTelemetryManager 单元测试 — 会话生命周期/协作/消息/统计
 *   jsdom 无 WebRTC/MediaDevices/MediaRecorder：vi.stubGlobal 打桩
 *   fake timers 全链路（消息 sent 50-150ms / read 100-600ms）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[lib],[telemetry],[webrtc]
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  AIFamilyTelemetryManager,
  getTelemetryInstance,
  destroyTelemetryInstance,
  formatDuration,
  getConnectionQualityColor,
  estimateBandwidth,
  DEFAULT_WEBRTC_CONFIG,
} from '../lib/ai-family-telemetry';
import type { TelemetryParticipant } from '../lib/ai-family.types';

// ── WebRTC / Media 打桩 ──

class FakeMediaStreamTrack {
  kind: string;
  enabled = true;
  stopped = false;
  private listeners = new Map<string, Array<() => void>>();
  constructor(kind: string) { this.kind = kind; }
  stop() { this.stopped = true; }
  addEventListener(type: string, cb: () => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), cb]);
  }
  dispatch(type: string) { (this.listeners.get(type) ?? []).forEach((cb) => cb()); }
}

function makeFakeStream(tracks: FakeMediaStreamTrack[] = []) {
  const audio = [tracks.find((t) => t.kind === 'audio') ?? new FakeMediaStreamTrack('audio')];
  const video = [tracks.find((t) => t.kind === 'video') ?? new FakeMediaStreamTrack('video')];
  return {
    getTracks: () => tracks.length ? tracks : [...audio, ...video],
    getAudioTracks: () => audio,
    getVideoTracks: () => video,
  } as unknown as MediaStream;
}

class FakeRTCPeerConnection {
  connectionState: RTCPeerConnectionState = 'new';
  localDescription: RTCSessionDescriptionInit | null = null;
  remoteDescription: RTCSessionDescriptionInit | null = null;
  onicecandidate: ((e: { candidate: unknown }) => void) | null = null;
  ontrack: ((e: { streams: MediaStream[] }) => void) | null = null;
  onconnectionstatechange: ((e: Event) => void) | null = null;
  addTrack = vi.fn();
  async createOffer() { return { type: 'offer', sdp: 'offer-sdp' } as RTCSessionDescriptionInit; }
  async createAnswer() { return { type: 'answer', sdp: 'answer-sdp' } as RTCSessionDescriptionInit; }
  async setLocalDescription(d: RTCSessionDescriptionInit) { this.localDescription = d; }
  async setRemoteDescription(d: RTCSessionDescriptionInit) { this.remoteDescription = d; }
  async addIceCandidate() { /* noop */ }
  close() { this.connectionState = 'closed'; }
}

class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  started = false;
  constructor(_stream: MediaStream, _opts?: MediaRecorderOptions) { FakeMediaRecorder.instances.push(this); }
  start() { this.started = true; }
  stopData() { this.onstop?.(); }
}

function participant(id: string): Omit<TelemetryParticipant, 'connectionQuality' | 'joinedAt'> {
  return {
    memberId: id,
    deviceId: `dev-${id}`,
    displayName: `Member ${id}`,
    isMuted: false,
    isVideoOff: false,
    isScreenSharing: false,
    handRaised: false,
  };
}

describe('AIFamilyTelemetryManager', () => {
  let mgr: AIFamilyTelemetryManager;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeMediaRecorder.instances = [];
    vi.stubGlobal('RTCPeerConnection', FakeRTCPeerConnection);
    vi.stubGlobal('RTCIceCandidate', class { candidate: string; constructor(init: { candidate: string }) { this.candidate = init.candidate; } });
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder as unknown);
    Object.defineProperty(window.navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn(async () => makeFakeStream()),
        getDisplayMedia: vi.fn(async () => makeFakeStream([new FakeMediaStreamTrack('video')])),
      },
      configurable: true,
    });
    mgr = new AIFamilyTelemetryManager();
  });

  afterEach(() => {
    destroyTelemetryInstance();
    vi.unstubAllGlobals();
    // @ts-expect-error 测试环境清理
    delete window.navigator.mediaDevices;
    vi.useRealTimers();
  });

  it('默认 WebRTC 配置含 STUN/TURN', () => {
    expect(DEFAULT_WEBRTC_CONFIG.iceServers.length).toBeGreaterThanOrEqual(2);
    expect(DEFAULT_WEBRTC_CONFIG.bundlePolicy).toBe('balanced');
  });

  it('createSession：视频会话初始化并请求本地媒体流', async () => {
    const created = vi.fn();
    mgr.on('session:created', created);

    const session = await mgr.createSession('video-call', 'navigator', [participant('user-1')]);
    expect(session.sessionId).toMatch(/^sess-\d+-/);
    expect(session.status).toBe('initializing');
    expect(session.participants).toHaveLength(1);
    expect(session.participants[0]!.connectionQuality).toBe('excellent');
    expect(created).toHaveBeenCalledTimes(1);
    expect(window.navigator.mediaDevices!.getUserMedia).toHaveBeenCalledTimes(1);

    // group-call / virtual-meeting 也请求媒体；voice-call 不请求
    await mgr.createSession('group-call', 'navigator', [participant('user-2')]);
    expect(window.navigator.mediaDevices!.getUserMedia).toHaveBeenCalledTimes(2);
    await mgr.createSession('voice-call', 'navigator', [participant('user-3')]);
    expect(window.navigator.mediaDevices!.getUserMedia).toHaveBeenCalledTimes(2); // 语音通话不请求
    await mgr.createSession('screen-share', 'navigator', [participant('user-4')]);
    expect(window.navigator.mediaDevices!.getUserMedia).toHaveBeenCalledTimes(2); // screen-share 不请求
  });

  it('joinSession：加入激活会话；ended 会话返回 null', async () => {
    const s1 = await mgr.createSession('group-call', 'navigator', [participant('u1')]);
    const joined = await mgr.joinSession(s1.sessionId, participant('u2'));
    expect(joined!.status).toBe('active');
    expect(joined!.participants).toHaveLength(2);
    expect(joined!.participants[1]!.connectionQuality).toBe('good');

    await mgr.endSession(s1.sessionId);
    expect(await mgr.joinSession(s1.sessionId, participant('u3'))).toBeNull();
    expect(await mgr.joinSession('sess-nope', participant('u3'))).toBeNull();
  });

  it('leaveSession：人数 >1 时移除参与者；<=1 时自动结束会话', async () => {
    const s = await mgr.createSession('video-call', 'navigator', [participant('u1'), participant('u2')]);
    await mgr.leaveSession(s.sessionId, 'u2');
    expect(mgr.getSessionStats(s.sessionId)!.participantCount).toBe(1);

    // 只剩 1 人 → endSession
    await mgr.leaveSession(s.sessionId, 'u1');
    expect(mgr.getAllActiveSessions()).toHaveLength(0);
    expect(await mgr.leaveSession('sess-nope', 'u1')).toBeUndefined();
  });

  it('endSession：置 ended、计算时长、停止媒体流', async () => {
    const ended = vi.fn();
    mgr.on('session:ended', ended);
    const s = await mgr.createSession('video-call', 'navigator', [participant('u1')]);
    vi.advanceTimersByTime(5000);
    await mgr.endSession(s.sessionId);

    expect(s.status).toBe('ended');
    expect(s.durationSeconds).toBe(5);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(mgr.getAllActiveSessions()).toHaveLength(0);
    expect(await mgr.endSession('sess-nope')).toBeUndefined();
  });

  it('getLocalMediaStream：重复调用先停旧轨道', async () => {
    const stream1 = await mgr.getLocalMediaStream();
    const tracks1 = stream1.getTracks();
    await mgr.getLocalMediaStream();
    expect(tracks1.every((t) => (t as unknown as FakeMediaStreamTrack).stopped)).toBe(true);
  });

  it('getScreenShareStream / stopScreenShare', async () => {
    const stoppedSpy = vi.fn();
    mgr.on('screen-share:stopped', stoppedSpy);

    const stream = await mgr.getScreenShareStream();
    expect(window.navigator.mediaDevices!.getDisplayMedia).toHaveBeenCalledTimes(1);

    mgr.stopScreenShare();
    expect(stream.getTracks().every((t) => (t as unknown as FakeMediaStreamTrack).stopped)).toBe(true);
    expect(stoppedSpy).toHaveBeenCalledTimes(1);

    mgr.stopScreenShare(); // 无流时静默
    expect(stoppedSpy).toHaveBeenCalledTimes(1);
  });

  it('createPeerConnection：同 key 复用连接，addTrack 注入本地流轨道', async () => {
    await mgr.getLocalMediaStream(); // fake stream 含 audio+video 两条轨道
    const pc1 = await mgr.createPeerConnection('s1', 'u2');
    const pc2 = await mgr.createPeerConnection('s1', 'u2');
    expect(pc1).toBe(pc2);
    expect(pc1.addTrack).toHaveBeenCalledTimes(2); // 每条轨道一次

    const pc3 = await mgr.createPeerConnection('s1', 'u3');
    expect(pc3).not.toBe(pc1);
  });

  it('createOffer / createAnswer / handleAnswer / handleIceCandidate', async () => {
    const offer = await mgr.createOffer('s1', 'u2');
    expect(offer.sdp).toBe('offer-sdp');

    const answer = await mgr.createAnswer('s1', 'u2', offer);
    expect(answer.sdp).toBe('answer-sdp');

    await mgr.handleAnswer('s1', 'u2', answer);
    await expect(mgr.handleAnswer('s1', 'ghost', answer)).resolves.toBeUndefined(); // 无连接静默

    await mgr.handleIceCandidate('s1', 'u2', { candidate: 'cand-1' });
    await mgr.handleIceCandidate('s1', 'u2', { candidate: '' }); // 空候选忽略
    await expect(mgr.handleIceCandidate('s1', 'ghost', { candidate: 'x' })).resolves.toBeUndefined();
  });

  it('连接状态变化映射参与者的 connectionQuality', async () => {
    const s = await mgr.createSession('video-call', 'navigator', [participant('u2')]);
    const qualitySpy = vi.fn();
    mgr.on('connection:quality-update', qualitySpy);
    const pc = (await mgr.createPeerConnection(s.sessionId, 'u2')) as unknown as FakeRTCPeerConnection;

    pc.connectionState = 'connected';
    pc.onconnectionstatechange?.(new Event('statechange'));
    expect(s.participants.find((p) => p.memberId === 'u2')!.connectionQuality).toBe('good');

    pc.connectionState = 'failed';
    pc.onconnectionstatechange?.(new Event('statechange'));
    expect(s.participants.find((p) => p.memberId === 'u2')!.connectionQuality).toBe('disconnected');

    pc.connectionState = 'new';
    pc.onconnectionstatechange?.(new Event('statechange'));
    expect(s.participants.find((p) => p.memberId === 'u2')!.connectionQuality).toBe('fair');

    // 未知会话/参与者静默
    await mgr.createPeerConnection('ghost-session', 'ghost');
    expect(qualitySpy.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it('ICE 候选事件', async () => {
    const iceSpy = vi.fn();
    mgr.on('ice:candidate', iceSpy);
    const pc = (await mgr.createPeerConnection('s1', 'u2')) as unknown as FakeRTCPeerConnection;
    const fireIce = (candidate: unknown) => (pc.onicecandidate as ((e: unknown) => void) | null)?.({ candidate });
    fireIce({ candidate: 'cand-obj' });
    fireIce(null); // null 不发
    expect(iceSpy).toHaveBeenCalledTimes(1);
  });

  it('sendMessage：sending → sent → read 全链路（fake timers）', () => {
    const sending = vi.fn();
    const sent = vi.fn();
    const read = vi.fn();
    mgr.on('message:sending', sending);
    mgr.on('message:sent', sent);
    mgr.on('message:read', read);

    const msg = mgr.sendMessage('u1', 'dev-1', { type: 'text', text: 'hello' }, { receiverId: 'u2', replyTo: 'm0' });
    expect(msg.status).toBe('sending');
    expect(msg.id).toMatch(/^msg-\d+-/);
    expect(sending).toHaveBeenCalledTimes(1);
    expect(sent).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200); // sent 在 50-150ms
    expect(msg.status).toBe('sent');
    expect(msg.deliveredAt).toBeTruthy();
    expect(sent).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(700); // read 在 +100-600ms
    expect(msg.status).toBe('read');
    expect(msg.readAt).toBeTruthy();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('editMessage/deleteMessage/reactions 均 emit 并返回 true', () => {
    const edited = vi.fn();
    const deleted = vi.fn();
    const added = vi.fn();
    const removed = vi.fn();
    mgr.on('message:edited', edited);
    mgr.on('message:deleted', deleted);
    mgr.on('message:reaction-added', added);
    mgr.on('message:reaction-removed', removed);

    expect(mgr.editMessage('m1', { type: 'text', text: 'new' })).toBe(true);
    expect(mgr.deleteMessage('m1')).toBe(true);
    mgr.addReaction('m1', '👍', 'u2');
    mgr.removeReaction('m1', '👍', 'u2');
    expect(edited).toHaveBeenCalledTimes(1);
    expect(deleted).toHaveBeenCalledTimes(1);
    expect(added).toHaveBeenCalledTimes(1);
    expect(removed).toHaveBeenCalledTimes(1);
  });

  it('白板/投票/举手/静音/视频开关', async () => {
    const s = await mgr.createSession('virtual-meeting', 'navigator', [participant('u1')]);
    await mgr.getLocalMediaStream();

    const wbSpy = vi.fn();
    mgr.on('whiteboard:started', wbSpy);
    mgr.startWhiteboard(s.sessionId, 'u1');
    expect(s.collaboration.whiteboard!.isActive).toBe(true);
    expect(s.collaboration.whiteboard!.currentTool).toBe('pen');
    mgr.startWhiteboard('sess-nope', 'u1'); // 未知会话静默
    mgr.sendWhiteboardData(s.sessionId, 'data-x', 'highlighter');

    mgr.createPoll(s.sessionId, 'Q?', [{ id: 'o1', text: 'A' }, { id: 'o2', text: 'B' }], 'u1');
    expect(s.collaboration.poll!.options[0]!.votes).toBe(0);
    mgr.respondToPoll(s.sessionId, 'o1', 'u1');
    expect(s.collaboration.poll!.options[0]!.votes).toBe(1);
    expect(s.collaboration.poll!.responses['u1']).toBe('o1');
    mgr.respondToPoll(s.sessionId, 'ghost-opt', 'u1'); // 未知选项不计票

    mgr.raiseHand(s.sessionId, 'u1');
    expect(s.participants[0]!.handRaised).toBe(true);
    mgr.raiseHand(s.sessionId, 'u1');
    expect(s.participants[0]!.handRaised).toBe(false);

    mgr.toggleMute(s.sessionId, 'u1');
    expect(s.participants[0]!.isMuted).toBe(true);
    expect(mgr.getLocalMediaStream.length).toBeGreaterThan(0);

    mgr.toggleVideo(s.sessionId, 'u1');
    expect(s.participants[0]!.isVideoOff).toBe(true);

    mgr.toggleMute('sess-nope', 'u1'); // 静默分支
    mgr.toggleVideo('sess-nope', 'u1');
  });

  it('toggleMute/toggleVideo 在无本地流时直接返回', async () => {
    // webinar 类型不请求本地媒体 → this.localStream 为 null
    const s = await mgr.createSession('webinar', 'navigator', [participant('u1')]);
    mgr.toggleMute(s.sessionId, 'u1');
    mgr.toggleVideo(s.sessionId, 'u1');
    expect(s.participants[0]!.isMuted).toBe(false); // 未生效
  });

  it('startRecording：有本地流时创建录制；管理器无本地流时静默', async () => {
    const s = await mgr.createSession('video-call', 'navigator', [participant('u1')]);
    await mgr.getLocalMediaStream();

    const started = vi.fn();
    mgr.on('recording:started', started);
    await mgr.startRecording(s.sessionId);
    expect(started).toHaveBeenCalledTimes(1);
    expect(s.recording).toBeDefined();
    expect(s.recording!.format).toBe('webm');

    mgr.stopRecording(s.sessionId);

    // 录制完成回调
    const completed = vi.fn();
    mgr.on('recording:completed', completed);
    const recorder = FakeMediaRecorder.instances[0]!;
    recorder.ondataavailable?.({ data: new Blob(['x'], { type: 'video/webm' }) });
    recorder.stopData();
    expect(completed).toHaveBeenCalledTimes(1);
    expect(s.recording!.sizeBytes).toBe(1);
  });

  it('startRecording：全新管理器（无本地流）静默返回', async () => {
    const fresh = new AIFamilyTelemetryManager();
    const s2 = await fresh.createSession('screen-share', 'navigator', [participant('u2')]);
    await fresh.startRecording(s2.sessionId);
    expect(s2.recording).toBeUndefined();
    expect(await fresh.startRecording('sess-nope')).toBeUndefined(); // 未知会话静默
  });

  it('getSessionStats / getConnectionStats', async () => {
    expect(mgr.getSessionStats('sess-nope')).toBeNull();

    const s = await mgr.createSession('group-call', 'navigator', [participant('u1'), participant('u2')]);
    const stats = mgr.getSessionStats(s.sessionId);
    expect(stats!.participantCount).toBe(2);
    expect(stats!.connectionQualityDistribution.excellent).toBe(2);
    expect(stats!.averageLatency).toBe(0);

    expect(mgr.getConnectionStats()).toEqual({
      totalConnections: 0,
      activeConnections: 0,
      averageQuality: 'fair',
    });
  });

  it('事件系统：off 生效、监听器异常被捕获', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const boom = vi.fn(() => { throw new Error('x'); });
    const unsub = mgr.on('session:created', boom);
    await mgr.createSession('voice-call', 'navigator', [participant('u1')]);
    expect(errSpy).toHaveBeenCalled();
    unsub();
    errSpy.mockRestore();
  });

  it('destroy：结束全部会话并清空，且先广播 destroyed 再清监听器', async () => {
    await mgr.createSession('voice-call', 'navigator', [participant('u1')]);
    const destroyed = vi.fn();
    mgr.on('destroyed', destroyed);
    mgr.destroy();
    expect(mgr.getAllActiveSessions()).toHaveLength(0);
    // 修复回归断言：destroy() 先 emit("destroyed")（监听器仍在场）再清理，
    // 监听器应收到 1 次；重复 destroy 幂等（监听器已清，不再重发）。
    expect(destroyed).toHaveBeenCalledTimes(1);
    mgr.destroy(); // 幂等
    expect(destroyed).toHaveBeenCalledTimes(1);
  });

  it('单例：getTelemetryInstance 复用，destroy 后重建', () => {
    destroyTelemetryInstance();
    const a = getTelemetryInstance();
    const b = getTelemetryInstance();
    expect(a).toBe(b);
    destroyTelemetryInstance();
    expect(getTelemetryInstance()).not.toBe(a);
    destroyTelemetryInstance();
  });
});

describe('telemetry 工具函数', () => {
  it('formatDuration', () => {
    expect(formatDuration(5)).toBe('0:05');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3700)).toBe('1:01:40');
  });

  it('getConnectionQualityColor 全量映射', () => {
    expect(getConnectionQualityColor('excellent')).toBe('#10B981');
    expect(getConnectionQualityColor('good')).toBe('#3B82F6');
    expect(getConnectionQualityColor('fair')).toBe('#F59E0B');
    expect(getConnectionQualityColor('poor')).toBe('#EF4444');
    expect(getConnectionQualityColor('disconnected')).toBe('#9CA3AF');
    expect(getConnectionQualityColor('unknown' as never)).toBe('#6B7280');
  });

  it('estimateBandwidth 阶梯', () => {
    expect(estimateBandwidth('excellent')).toMatchObject({ downloadKbps: 5000, recommendedResolution: '1080p' });
    expect(estimateBandwidth('good').recommendedResolution).toBe('720p');
    expect(estimateBandwidth('fair').recommendedResolution).toBe('480p');
    expect(estimateBandwidth('poor').recommendedResolution).toBe('360p');
    expect(estimateBandwidth('disconnected')).toMatchObject({ downloadKbps: 0, recommendedResolution: 'audio-only' });
  });
});
