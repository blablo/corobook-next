require "test_helper"

class PublicLibraryTest < ActionDispatch::IntegrationTest
  setup do
    @church = Church.create!(name: "Gracia", subdomain: "gracia", ccli_license_number: "123")
    @song = @church.songs.create!(title: "Himno", author: "Ana", song_key: "G",
                                  chordpro_source: "{key: G}\n[G]Hola [C]mundo")
    @admin = @church.users.create!(email: "admin@example.com", password: "secret123", role: "admin")
  end

  test "the library is private by default" do
    assert_not @church.public_library?
    get public_library_path("gracia")
    assert_response :not_found
    get public_library_song_path("gracia", @song)
    assert_response :not_found
  end

  test "a public church lists its songs without signing in" do
    @church.update!(public_library: true)
    get public_library_path("gracia")
    assert_response :success
    assert_select "[data-role=public-songs] a", text: /Himno/
  end

  test "search filters the list" do
    @church.update!(public_library: true)
    @church.songs.create!(title: "Otro", chordpro_source: "[D]Nada")
    get public_library_path("gracia", q: "himno")
    assert_select "[data-role=public-songs] a", count: 1
  end

  test "a song page shows lyrics and chords" do
    @church.update!(public_library: true)
    get public_library_song_path("gracia", @song)
    assert_response :success
    assert_select "[data-role=chord]", text: "G"
    assert_select "[data-role=sheet-line]", text: /Hola/
  end

  test "another church's song is not reachable through this church" do
    @church.update!(public_library: true)
    other = Church.create!(name: "Otra", subdomain: "otra", public_library: true)
    secret = other.songs.create!(title: "Ajena", chordpro_source: "[C]x")
    get public_library_song_path("gracia", secret)
    assert_response :not_found
  end

  test "publishing requires a subdomain" do
    church = Church.new(name: "Sin", public_library: true)
    assert_not church.valid?
    assert church.errors[:subdomain].any?
  end

  test "an admin can turn the library on from settings" do
    post login_path, params: { church_id: @church.id, email: @admin.email, password: "secret123" }
    patch settings_path, params: { church: { public_library: "1" } }
    assert_redirected_to settings_path
    assert @church.reload.public_library?
  end
end
