require "test_helper"

class WebrtcSpikeChannelTest < ActionCable::Channel::TestCase
  test "subscribes to the room's stream" do
    subscribe room: "abcd1234", peer: "peer01"
    assert subscription.confirmed?
    assert_has_stream "webrtc_spike:abcd1234"
  end

  test "rejects a bad room code or peer id" do
    subscribe room: "no", peer: "peer01"
    assert subscription.rejected?

    subscribe room: "abcd1234", peer: "<script>"
    assert subscription.rejected?
  end

  test "relays a signal to the room, stamped with the sender" do
    subscribe room: "abcd1234", peer: "peer01"
    assert_broadcast_on("webrtc_spike:abcd1234", { "from" => "peer01", "to" => "host01", "kind" => "offer", "payload" => { "sdp" => "x" } }) do
      perform :signal, kind: "offer", to: "host01", payload: { sdp: "x" }
    end
  end

  test "drops an oversized payload" do
    subscribe room: "abcd1234", peer: "peer01"
    assert_no_broadcasts("webrtc_spike:abcd1234") do
      perform :signal, kind: "ice", to: "*", payload: { candidate: "x" * 20_000 }
    end
  end
end
