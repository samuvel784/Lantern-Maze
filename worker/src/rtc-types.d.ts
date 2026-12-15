// The shared protocol types mention browser WebRTC shapes; Workers only relay them as opaque JSON.
interface RTCSessionDescriptionInit {
  type?: string;
  sdp?: string;
}
interface RTCIceCandidateInit {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}
