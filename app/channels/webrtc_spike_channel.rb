# Signaling relay for the WebRTC spike page (WebrtcSpikesController). Everyone subscribed to the
# same room code receives every signal; each client ignores signals not addressed to it. The
# server never looks inside the payload (SDP offers/answers and ICE candidates).
class WebrtcSpikeChannel < ActionCable::Channel::Base
  ROOM = /\A[a-z0-9]{6,32}\z/
  PEER = /\A[a-z0-9]{6,32}\z/
  MAX_PAYLOAD = 16_000

  def self.valid_room(value)
    room = value.to_s.downcase
    room.match?(ROOM) ? room : nil
  end

  def subscribed
    room = self.class.valid_room(params[:room])
    return reject if room.nil? || !params[:peer].to_s.match?(PEER)

    stream_from "webrtc_spike:#{room}"
  end

  def signal(data)
    payload = data["payload"]
    return if payload.to_json.bytesize > MAX_PAYLOAD

    ActionCable.server.broadcast("webrtc_spike:#{params[:room].to_s.downcase}", {
      "from" => params[:peer].to_s, "to" => data["to"].to_s, "kind" => data["kind"].to_s, "payload" => payload
    })
  end
end
