require "test_helper"

class WebrtcSpikePageTest < ActionDispatch::IntegrationTest
  test "the start page needs no sign-in" do
    get webrtc_spike_path
    assert_response :success
    assert_select "input[type=submit][value='Start test']"
  end

  test "the host page shows a QR code for the join link" do
    get webrtc_spike_path(room: "abcd1234", role: "host", stun: "1")
    assert_response :success
    assert_select "[data-controller=webrtc-spike][data-webrtc-spike-role-value=host][data-webrtc-spike-stun-value=true]"
    assert_select "svg[role=img]"
    assert_select "a[href*='room=abcd1234'][href*='role=peer'][href*='stun=1']"
  end

  test "a bad room code falls back to the start page" do
    get webrtc_spike_path(room: "x", role: "peer")
    assert_select "[data-controller=webrtc-spike]", count: 0
  end
end
