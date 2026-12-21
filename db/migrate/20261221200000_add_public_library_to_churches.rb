# Lets a church publish its song library read-only at /church/:subdomain. Off by default.
class AddPublicLibraryToChurches < ActiveRecord::Migration[8.1]
  def change
    add_column :churches, :public_library, :boolean, default: false, null: false
  end
end
