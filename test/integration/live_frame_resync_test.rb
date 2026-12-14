require "test_helper"

class LiveFrameResyncTest < ActionDispatch::IntegrationTest
  setup do
    @church = Church.create!(name: "Central", ccli_license_number: "9876543")
    @song = @church.songs.create!(title: "Himno", song_key: "G", chordpro_source: "{key: G}\n[G]Hola [C]mundo")
    @set = @church.service_sets.create!(name: "Domingo")
    @set.set_items.create!(position: 0, item_type: "song", song: @song)
    @session = LiveSession.launch(@set)
  end

  test "the projector catches up with a frame newer than the one it shows" do
    @session.update!(current_section_index: 1, position_version: 3)
    get projector_frame_path(@session.projector_token, v: 2)
    assert_response :success
    assert_equal "text/vnd.turbo-stream.html", response.media_type
    assert_includes response.body, %(data-follower-version-value="3")
    assert_includes response.body, "Hola mundo"
  end

  test "an unchanged frame is a 204" do
    get projector_frame_path(@session.projector_token, v: @session.position_version)
    assert_response :no_content
  end

  test "the speaker gets the projector frame" do
    get speaker_frame_path(@session.speaker_token, v: -1)
    assert_response :success
    assert_includes response.body, %(data-role="projector-frame")
  end

  test "the musician frame comes at the musician's own key" do
    @session.update!(current_section_index: 1)
    get musician_frame_path(@session.musician_token, v: -1, key: "A")
    assert_response :success
    assert_includes response.body, %(data-role="musician-frame")
    assert_includes response.body, ">A<"
  end

  test "the permanent musician link catches up too" do
    get service_musician_frame_path(@set.musician_token, v: -1)
    assert_response :success
    assert_includes response.body, %(data-role="musician-frame")
  end

  test "a follower that missed the end gets the ended frame" do
    token = @session.projector_token
    @session.end!
    get projector_frame_path(token, v: 1)
    assert_response :success
    assert_includes response.body, %(data-role="ended-frame")
  end

  test "live pages point their resync at the frame" do
    get projector_path(@session.projector_token)
    assert_select "[data-connection-url-value=?]", projector_frame_path(@session.projector_token)

    get musician_path(@session.musician_token, key: "A")
    assert_select "[data-connection-url-value=?]", musician_frame_path(@session.musician_token, key: "A")
    assert_select "[data-role=offline-badge][hidden]"
  end

  test "the service worker is served" do
    get pwa_service_worker_path
    assert_response :success
    assert_equal "text/javascript", response.media_type
    assert_includes response.body, "corobook-offline-v1"
  end
end
